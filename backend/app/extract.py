"""拾获图抽类别和颜色。G 实现。不调用 match。

支持两种外部接口，密钥都不得写入仓库：

- OpenAI 兼容：`CLF_MODEL_BASE_URL`、`CLF_MODEL_API_KEY`、`CLF_MODEL_NAME`
- 旧自定义 JSON：`CLF_MODEL_API_URL`、`CLF_MODEL_API_KEY`

两者都不配置时，任务直接 failed/no_model，前端走手填（CON-11）。
"""

import json
import os
import re
import threading
import urllib.error
import urllib.request
from base64 import b64encode
from dataclasses import dataclass
from uuid import uuid4

from app.errors import NotFound
from app.files import read_image
from app.schemas import Item, Job, JobErrorCode, User
from app.tags import write_model_tags

PROMPT_VERSION = "tags-v1"
MODEL_TIMEOUT_SECONDS = 20

_KEY_ENV = "CLF_MODEL_API_KEY"
_BASE_ENV = "CLF_MODEL_BASE_URL"
_MODEL_ENV = "CLF_MODEL_NAME"
_URL_ENV = "CLF_MODEL_API_URL"

_OPENAI_PROMPT = (
    "Read the redacted photo of a lost-and-found item. "
    'Return only one JSON object with exactly two string keys: "category" and "color". '
    "category must be one of: earphones, campus_card, keys, bottle, book, clothing, "
    "electronics, umbrella, bag, other, unknown. "
    "color must be one of: black, white, gray, red, orange, yellow, green, blue, "
    "purple, pink, brown, multi, unknown. "
    'Use "unknown" if unsure. Do not return brand, description, reasons, or markdown.'
)

JOBS: dict[str, Job] = {}
_LOCK = threading.Lock()


class _NoModel(Exception):
    """没有可用的模型配置，或密钥被拒绝。"""


@dataclass(frozen=True)
class _ModelConfig:
    provider: str
    url: str
    key: str
    model: str | None


def _openai_url(base: str) -> str:
    """允许 base 是 /v1，也允许直接给完整的 /chat/completions 地址。"""
    base = base.rstrip("/")
    if base.endswith("/chat/completions"):
        return base
    return f"{base}/chat/completions"


def _model_config() -> _ModelConfig | None:
    key = os.environ.get(_KEY_ENV, "").strip()
    if not key:
        return None
    base = os.environ.get(_BASE_ENV, "").strip()
    model = os.environ.get(_MODEL_ENV, "").strip()
    if base and model:
        return _ModelConfig("openai", _openai_url(base), key, model)
    legacy = os.environ.get(_URL_ENV, "").strip()
    if legacy:
        return _ModelConfig("custom", legacy, key, None)
    return None


def _fail(job: Job, error_code: JobErrorCode) -> None:
    with _LOCK:
        job.status = "failed"
        job.error_code = error_code


def enqueue(item: Item) -> Job:
    """无模型配置时任务直接失败。有配置时先记为处理中，再异步识别。"""
    failed = _model_config() is None
    job = Job(
        id=str(uuid4()),
        item_id=item.id,
        status="failed" if failed else "processing",
        error_code="no_model" if failed else None,
        prompt_version=PROMPT_VERSION,
    )
    with _LOCK:
        JOBS[job.id] = job
    if not failed:
        threading.Thread(target=run_extract, args=(job.id,), daemon=True).start()
    return job.model_copy()


def run_extract(job_id: str) -> None:
    """读涂黑图并写入未确认标签。不得调用匹配。"""
    try:
        _run_extract(job_id)
    finally:
        try:
            from app.db import save_state

            save_state()
        except Exception:
            import logging

            logging.getLogger("clf.db").exception("识别结束后保存数据库失败")


def drop_for_item(item_id: str) -> None:
    with _LOCK:
        for job_id, job in list(JOBS.items()):
            if job.item_id == item_id:
                del JOBS[job_id]


def _run_extract(job_id: str) -> None:
    with _LOCK:
        job = JOBS.get(job_id)
    if job is None or job.status != "processing":
        return

    from app.items import ITEMS

    item = ITEMS.get(job.item_id)
    if item is None or item.image_id is None:
        _fail(job, "no_model")
        return

    try:
        viewer = User(
            id=item.owner_id,
            student_no=item.owner_id,
            nickname=item.owner_id,
            role="user",
        )
        image = read_image(item.image_id, viewer)
        category, color = extract_labels(image)
    except _NoModel:
        _fail(job, "no_model")
        return
    except (TimeoutError, NotFound, OSError):
        _fail(job, "timeout")
        return

    write_model_tags(item, category, color)
    with _LOCK:
        if job.status == "processing":
            job.status = "succeeded"
            job.error_code = None


def _image_mime(data: bytes) -> str:
    if data.startswith(b"\xff\xd8\xff"):
        return "image/jpeg"
    if data.startswith(b"\x89PNG\r\n\x1a\n"):
        return "image/png"
    if len(data) >= 12 and data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "image/webp"
    return "image/jpeg"


def _clean(value: object) -> str | None:
    if not isinstance(value, str):
        return None
    value = value.strip().lower()
    return value or None


def _tags_from_mapping(body: object) -> tuple[str | None, str | None]:
    if not isinstance(body, dict):
        return None, None
    return _clean(body.get("category")), _clean(body.get("color"))


def _openai_content(body: object) -> str | None:
    if not isinstance(body, dict):
        return None
    choices = body.get("choices")
    if not isinstance(choices, list) or not choices:
        return None
    choice = choices[0]
    message = choice.get("message") if isinstance(choice, dict) else None
    content = message.get("content") if isinstance(message, dict) else None
    if isinstance(content, str):
        return content
    if isinstance(content, list):
        parts = [
            part["text"]
            for part in content
            if isinstance(part, dict) and isinstance(part.get("text"), str)
        ]
        return "".join(parts) or None
    return None


def _parse_tags(text: str) -> tuple[str | None, str | None]:
    """模型被要求只返回 JSON；兼容代码围栏和前后多余文字。"""
    cleaned = text.strip()
    if cleaned.startswith("```"):
        cleaned = re.sub(r"^```[a-zA-Z]*\s*", "", cleaned)
        cleaned = re.sub(r"\s*```$", "", cleaned)
    try:
        data = json.loads(cleaned)
    except json.JSONDecodeError:
        match = re.search(r"\{.*\}", cleaned, re.DOTALL)
        if match is None:
            raise TimeoutError("模型返回格式不正确") from None
        try:
            data = json.loads(match.group(0))
        except json.JSONDecodeError as exc:
            raise TimeoutError("模型返回格式不正确") from exc
    if not isinstance(data, dict):
        raise TimeoutError("模型返回格式不正确")
    category, color = _clean(data.get("category")), _clean(data.get("color"))
    if category is None and color is None:
        raise TimeoutError("模型没有返回类别或颜色")
    return category, color


def _post_json(url: str, key: str, payload: dict) -> object:
    request = urllib.request.Request(
        url,
        data=json.dumps(payload).encode(),
        headers={
            "Authorization": f"Bearer {key}",
            "Content-Type": "application/json",
        },
        method="POST",
    )
    try:
        with urllib.request.urlopen(request, timeout=MODEL_TIMEOUT_SECONDS) as response:
            return json.loads(response.read().decode())
    except urllib.error.HTTPError as exc:
        if exc.code in (401, 403):
            raise _NoModel() from exc
        raise TimeoutError("模型调用失败") from exc
    except TimeoutError as exc:
        raise TimeoutError("模型调用超时") from exc
    except urllib.error.URLError as exc:
        raise TimeoutError("模型调用超时") from exc


def _extract_openai(config: _ModelConfig, image_bytes: bytes) -> tuple[str | None, str | None]:
    mime = _image_mime(image_bytes)
    data_url = f"data:{mime};base64,{b64encode(image_bytes).decode('ascii')}"
    payload = {
        "model": config.model,
        "messages": [
            {
                "role": "user",
                "content": [
                    {"type": "text", "text": _OPENAI_PROMPT},
                    {"type": "image_url", "image_url": {"url": data_url}},
                ],
            }
        ],
        "temperature": 0,
        "max_tokens": 120,
    }
    # deepseek-flash 默认先思考。不关掉的话，120 个 token 用在思考上，content 是空的。
    if "deepseek.com" in config.url:
        payload["thinking"] = {"type": "disabled"}
    body = _post_json(config.url, config.key, payload)
    content = _openai_content(body)
    if content is None:
        raise TimeoutError("模型没有返回内容")
    return _parse_tags(content)


def _extract_custom(config: _ModelConfig, image_bytes: bytes) -> tuple[str | None, str | None]:
    body = _post_json(
        config.url,
        config.key,
        {
            "prompt_version": PROMPT_VERSION,
            "image_base64": b64encode(image_bytes).decode("ascii"),
        },
    )
    return _tags_from_mapping(body)


def extract_labels(image_bytes: bytes) -> tuple[str | None, str | None]:
    """把涂黑图交给模型，只要类别和颜色。超时 20 秒。"""
    config = _model_config()
    if config is None:
        raise _NoModel()
    if config.provider == "openai":
        return _extract_openai(config, image_bytes)
    return _extract_custom(config, image_bytes)


def get_job(viewer: User, job_id: str) -> Job:
    """只有物品主人能看自己的识别进度。"""
    with _LOCK:
        job = JOBS.get(job_id)
    if job is None:
        raise NotFound("没有这个识别任务")

    from app.items import ITEMS

    item = ITEMS.get(job.item_id)
    if item is None or item.owner_id != viewer.id:
        raise NotFound("没有这个识别任务")
    return job.model_copy()
