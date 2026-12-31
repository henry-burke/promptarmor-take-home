import type { Instrumentation } from "next";

// Only route templates and framework classifications. Never export the raw URL,
// request headers, payload, exception message, or an unsanitized stack.
export const onRequestError: Instrumentation.onRequestError = async (
  error,
  _request,
  context,
) => {
  console.error(
    JSON.stringify({
      event: "request_error",
      route: context.routePath,
      kind: context.routeType,
      digest:
        error instanceof Error &&
        "digest" in error &&
        typeof error.digest === "string" &&
        /^[a-zA-Z0-9_-]{1,64}$/.test(error.digest)
          ? error.digest
          : undefined,
    }),
  );
};
