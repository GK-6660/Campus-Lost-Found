/** 组 C：提交举报。只举报对方物品，所有请求通过公共入口。 */

import { newRequestId, request } from "./client";

export type Report = {
  id: string;
  item_id: string;
  reason: string;
  created_at: string;
  status: "open" | "closed";
};

/**
 * 调用 API-RPT-01。reason 为 1–200 个字符。
 * 同一次重试必须传入原 requestId；调用方不传时才生成新的。
 */
export function createReport(
  itemId: string,
  reason: string,
  requestId: string = newRequestId(),
): Promise<Report> {
  return request<Report>("/reports", {
    method: "POST",
    body: { item_id: itemId, reason, request_id: requestId },
  });
}
