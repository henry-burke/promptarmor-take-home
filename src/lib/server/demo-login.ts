// Never log the provider response, credentials, cookies or identity.
type Failure = { status?: number; code?: string; name?: string };
export async function demoLogin(
  attempt: () => Promise<{
    error: Failure | null;
    data: { user: { id: string } | null };
  }>,
  requestId: string,
) {
  for (let n = 1; n <= 2; n++) {
    const { data, error } = await attempt().catch((cause: unknown) => {
      if (!(cause instanceof TypeError)) throw cause;
      return {
        error: { name: "AuthRetryableFetchError", status: 0, code: undefined },
        data: { user: null },
      };
    });
    if (!error && data.user) return { id: data.user.id };
    const status = error?.status ?? 0;
    const transient =
      status === 408 ||
      (status >= 500 && status < 600) ||
      (!status && error?.name === "AuthRetryableFetchError");
    const category =
      status === 429 ? "limit" : transient ? "temporary" : "login";
    console.warn(
      JSON.stringify({
        event: "demo_storage_auth_failed",
        requestId,
        attempt: n,
        status,
        category,
        kind: error?.name?.match(/^Auth[A-Za-z]{1,50}$/)?.[0],
        code: error?.code?.match(/^[a-z_]{1,60}$/)?.[0],
      }),
    );
    if (!transient || n === 2) return { failure: category };
    await new Promise((resolve) => setTimeout(resolve, 400));
  }
  throw Error("Unexpected login state");
}
