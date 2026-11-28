// A path, never a URL. The application is served from one origin in every
// environment — behind the Gateway in the cluster and in a deployment, and
// behind the dev server's proxy when the frontend runs on the host — so the
// backend is always reachable at a path on the current origin. An absolute URL
// here would be a second origin, and the backend carries no CORS configuration
// to make one work.
export const API_URL = import.meta.env.VITE_API_URL ?? '/graphql/'

/**
 * Every machine-readable reason the schema attaches to a refusal (see `fail`
 * and `VALIDATION_REFUSALS` in the backend's exercises/schema.py). A code
 * added there is added here too, or the frontend cannot name it.
 */
export type RefusalCode =
  | 'BLANK'
  | 'DUPLICATE'
  | 'INVALID'
  | 'INVALID_CLIENT_ID'
  | 'INVALID_SIZE'
  | 'NOT_FOUND'
  | 'RATE_LIMITED'
  | 'TOO_LONG'
  | 'UNSUPPORTED_LANGUAGE'

/** What a GraphQL response body looks like on the wire. */
interface GraphQLResponse<TData> {
  data?: TData
  errors?: { message: string; extensions?: { code?: string } }[]
}

/**
 * A request the API refused. `code` is the machine-readable reason the schema
 * attaches to a refusal (`RATE_LIMITED`, `BLANK`, …), or null for a failure
 * that carries none — a server error, a malformed query.
 */
export class GraphQLRequestError extends Error {
  readonly code: RefusalCode | null

  constructor(message: string, code: RefusalCode | null = null) {
    super(message)
    this.name = 'GraphQLRequestError'
    this.code = code
  }
}

/**
 * POST one document and return its `data`. A refusal from the API or a non-2xx
 * answer throws a GraphQLRequestError; a request that never got an answer
 * throws whatever `fetch` threw, untouched.
 *
 * `TData` is the shape of what the query selects, declared next to the query by
 * its caller. Nothing checks it at run time: the response is trusted to match
 * the document that was sent, which the schema guarantees.
 */
export async function graphql<TData, TVariables extends object = Record<string, never>>(
  query: string,
  variables?: TVariables,
): Promise<TData> {
  const response = await fetch(API_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ query, variables: variables ?? {} }),
  })

  if (!response.ok) {
    throw new GraphQLRequestError(`The backend responded ${response.status}`)
  }

  // The JSON boundary: the one place an untyped value is given a type.
  const body = (await response.json()) as GraphQLResponse<TData>

  // A GraphQL error arrives as HTTP 200 with an `errors` array, so checking
  // response.ok alone would report success on a broken query.
  const [first] = body.errors ?? []
  if (first) {
    // The schema emits only RefusalCode values; any other string would be a
    // backend change this file has not caught up with yet.
    const code = (first.extensions?.code ?? null) as RefusalCode | null
    throw new GraphQLRequestError(first.message, code)
  }

  return body.data as TData
}
