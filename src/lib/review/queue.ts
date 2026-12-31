import { Status, ProductLine, type Prisma } from "@prisma/client";
import { mondayUTC } from "./calendar";
import { z } from "zod";
export const pageSize = 25;
export const windowMs = 48 * 3600000;
export function urgency(status: Status, launch: Date, now: Date) {
  if (status === "APPROVED" || status === "REJECTED") return null;
  const delta = launch.getTime() - now.getTime();
  return delta < 0 ? "Overdue" : delta < windowMs ? "Urgent" : "Routine";
}
export function filters(
  params: Record<string, string | string[] | undefined>,
  reviewer: boolean,
  now: Date,
) {
  const status = z
    .enum([...Object.values(Status), "OPEN", "ALL"])
    .catch(reviewer ? "OPEN" : "ALL")
    .parse(params.status);
  const product = z
    .enum(ProductLine)
    .optional()
    .catch(undefined)
    .parse(params.product);
  const assignee = z
    .union([z.guid(), z.literal("none")])
    .optional()
    .catch(undefined)
    .parse(params.assignee);
  const page =
    typeof params.page === "string" && /^[1-9]\d{0,4}$/.test(params.page)
      ? Number(params.page)
      : 1;
  const search =
    typeof params.q === "string" ? params.q.trim().slice(0, 80) : "";
  const overdue = params.soon === "late";
  const soon = params.soon === "1";
  const metric = z
    .enum(["flagged", "week", "closed"])
    .optional()
    .catch(undefined)
    .parse(params.metric);
  const where: Prisma.SubmissionWhereInput = {
    status:
      status === "OPEN"
        ? { in: ["PENDING", "IN_REVIEW"] }
        : status === "ALL"
          ? undefined
          : status,
    ...(search && {
      title: {
        contains: search.replace(/[\\%_]/g, "\\$&"),
        mode: "insensitive",
      },
    }),
    productLine: product,
    assigneeId: assignee === "none" ? null : assignee,
    ...(soon || overdue
      ? {
          launchDate: overdue
            ? { lt: now }
            : { gte: now, lt: new Date(now.getTime() + windowMs) },
          NOT: { status: { in: ["APPROVED", "REJECTED"] } },
        }
      : {}),
  };
  if (metric === "flagged")
    where.currentVersion = { precheckFlags: { not: [] } };
  if (metric === "closed") where.status = { in: ["APPROVED", "REJECTED"] };
  if (metric === "week") {
    where.status = "APPROVED";
    where.currentVersion = {
      events: {
        some: {
          action: "STATUS_CHANGED",
          metadata: { path: ["to"], equals: "APPROVED" },
          createdAt: { gte: mondayUTC(now) },
        },
      },
    };
  }
  return {
    metric,
    page,
    search,
    overdue,
    status,
    product,
    assignee,
    soon,
    where,
  };
}
