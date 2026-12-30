type AuthToken = string | undefined;
interface Auth {
  /**
   * Which part of the request do we use to send the auth?
   *
   * @default 'header'
   */
  in?: 'header' | 'query' | 'cookie';
  /**
   * A unique identifier for the security scheme.
   *
   * Defined only when there are multiple security schemes whose `Auth`
   * shape would otherwise be identical.
   */
  key?: string;
  /**
   * Header or query parameter name.
   *
   * @default 'Authorization'
   */
  name?: string;
  scheme?: 'basic' | 'bearer';
  type: 'apiKey' | 'http';
}
interface SerializerOptions<T> {
  /**
   * @default true
   */
  explode: boolean;
  style: T;
}
type ArrayStyle = 'form' | 'spaceDelimited' | 'pipeDelimited';
type ObjectStyle = 'form' | 'deepObject';
type QuerySerializer = (query: Record<string, unknown>) => string;
type BodySerializer = (body: unknown) => unknown;
type QuerySerializerOptionsObject = {
  allowReserved?: boolean;
  array?: Partial<SerializerOptions<ArrayStyle>>;
  object?: Partial<SerializerOptions<ObjectStyle>>;
};
type QuerySerializerOptions = QuerySerializerOptionsObject & {
  /**
   * Per-parameter serialization overrides. When provided, these settings
   * override the global array/object settings for specific parameter names.
   */
  parameters?: Record<string, QuerySerializerOptionsObject>;
};
type HttpMethod = 'connect' | 'delete' | 'get' | 'head' | 'options' | 'patch' | 'post' | 'put' | 'trace';
type Client$1<RequestFn = never, Config = unknown, MethodFn = never, BuildUrlFn = never, SseFn = never> = {
  /**
   * Returns the final request URL.
   */
  buildUrl: BuildUrlFn;
  getConfig: () => Config;
  request: RequestFn;
  setConfig: (config: Config) => Config;
} & { [K in HttpMethod]: MethodFn; } & ([SseFn] extends [never] ? {
  sse?: never;
} : {
  sse: { [K in HttpMethod]: SseFn; };
});
interface Config$1 {
  /**
   * Auth token or a function returning auth token. The resolved value will be
   * added to the request payload as defined by its `security` array.
   */
  auth?: ((auth: Auth) => Promise<AuthToken> | AuthToken) | AuthToken;
  /**
   * A function for serializing request body parameter. By default,
   * {@link JSON.stringify()} will be used.
   */
  bodySerializer?: BodySerializer | null;
  /**
   * An object containing any HTTP headers that you want to pre-populate your
   * `Headers` object with.
   *
   * {@link https://developer.mozilla.org/docs/Web/API/Headers/Headers#init See more}
   */
  headers?: RequestInit['headers'] | Record<string, string | number | boolean | (string | number | boolean)[] | null | undefined | unknown>;
  /**
   * The request method.
   *
   * {@link https://developer.mozilla.org/docs/Web/API/fetch#method See more}
   */
  method?: Uppercase<HttpMethod>;
  /**
   * A function for serializing request query parameters. By default, arrays
   * will be exploded in form style, objects will be exploded in deepObject
   * style, and reserved characters are percent-encoded.
   *
   * This method will have no effect if the native `paramsSerializer()` Axios
   * API function is used.
   *
   * {@link https://swagger.io/docs/specification/serialization/#query View examples}
   */
  querySerializer?: QuerySerializer | QuerySerializerOptions;
  /**
   * A function validating request data. This is useful if you want to ensure
   * the request conforms to the desired shape, so it can be safely sent to
   * the server.
   */
  requestValidator?: (data: unknown) => Promise<unknown>;
  /**
   * A function transforming response data before it's returned. This is useful
   * for post-processing data, e.g., converting ISO strings into Date objects.
   */
  responseTransformer?: (data: unknown) => Promise<unknown>;
  /**
   * A function validating response data. This is useful if you want to ensure
   * the response conforms to the desired shape, so it can be safely passed to
   * the transformers and returned to the user.
   */
  responseValidator?: (data: unknown) => Promise<unknown>;
}
/**
 * Arbitrary metadata passed through the `meta` request option.
 */
interface ClientMeta {}
type ServerSentEventsOptions<TData = unknown> = Omit<RequestInit, 'method'> & Pick<Config$1, 'method' | 'responseTransformer' | 'responseValidator'> & {
  /**
   * Fetch API implementation. You can use this option to provide a custom
   * fetch instance.
   *
   * @default globalThis.fetch
   */
  fetch?: typeof fetch;
  /**
   * Implementing clients can call request interceptors inside this hook.
   */
  onRequest?: (url: string, init: RequestInit) => Promise<Request>;
  /**
   * Callback invoked when a network or parsing error occurs during streaming.
   *
   * This option applies only if the endpoint returns a stream of events.
   *
   * @param error The error that occurred.
   */
  onSseError?: (error: unknown) => void;
  /**
   * Callback invoked when an event is streamed from the server.
   *
   * This option applies only if the endpoint returns a stream of events.
   *
   * @param event Event streamed from the server.
   * @returns Nothing (void).
   */
  onSseEvent?: (event: StreamEvent<TData>) => void;
  serializedBody?: RequestInit['body'];
  /**
   * Default retry delay in milliseconds.
   *
   * This option applies only if the endpoint returns a stream of events.
   *
   * @default 3000
   */
  sseDefaultRetryDelay?: number;
  /**
   * Maximum number of retry attempts before giving up.
   */
  sseMaxRetryAttempts?: number;
  /**
   * Maximum retry delay in milliseconds.
   *
   * Applies only when exponential backoff is used.
   *
   * This option applies only if the endpoint returns a stream of events.
   *
   * @default 30000
   */
  sseMaxRetryDelay?: number;
  /**
   * Optional sleep function for retry backoff.
   *
   * Defaults to using `setTimeout`.
   */
  sseSleepFn?: (ms: number) => Promise<void>;
  url: string;
};
interface StreamEvent<TData = unknown> {
  data: TData;
  event?: string;
  id?: string;
  retry?: number;
}
type ServerSentEventsResult<TData = unknown, TReturn = void, TNext = unknown> = {
  stream: AsyncGenerator<TData extends Record<string, unknown> ? TData[keyof TData] : TData, TReturn, TNext>;
};
type ErrInterceptor<Err, Res, Req, Options> = (error: Err,
/** response may be undefined due to a network error where no response object is produced */
response: Res | undefined,
/** request may be undefined, because error may be from building the request object itself */
request: Req | undefined, options: Options) => Err | Promise<Err>;
type ReqInterceptor<Req, Options> = (request: Req, options: Options) => Req | Promise<Req>;
type ResInterceptor<Res, Req, Options> = (response: Res, request: Req, options: Options) => Res | Promise<Res>;
declare class Interceptors<Interceptor> {
  fns: Array<Interceptor | null>;
  clear(): void;
  eject(id: number | Interceptor): void;
  exists(id: number | Interceptor): boolean;
  getInterceptorIndex(id: number | Interceptor): number;
  update(id: number | Interceptor, fn: Interceptor): number | Interceptor | false;
  use(fn: Interceptor): number;
}
interface Middleware<Req, Res, Err, Options> {
  error: Interceptors<ErrInterceptor<Err, Res, Req, Options>>;
  request: Interceptors<ReqInterceptor<Req, Options>>;
  response: Interceptors<ResInterceptor<Res, Req, Options>>;
}
type ResponseStyle = 'data' | 'fields';
interface Config<T extends ClientOptions$1 = ClientOptions$1> extends Omit<RequestInit, 'body' | 'headers' | 'method'>, Config$1 {
  /**
   * Base URL for all requests made by this client.
   */
  baseUrl?: T['baseUrl'];
  /**
   * Fetch API implementation. You can use this option to provide a custom
   * fetch instance.
   *
   * @default globalThis.fetch
   */
  fetch?: typeof fetch;
  /**
   * Please don't use the Fetch client for Next.js applications. The `next`
   * options won't have any effect.
   *
   * Install {@link https://www.npmjs.com/package/@hey-api/client-next `@hey-api/client-next`} instead.
   */
  next?: never;
  /**
   * Return the response data parsed in a specified format. By default, `auto`
   * will infer the appropriate method from the `Content-Type` response header.
   * You can override this behavior with any of the {@link Body} methods.
   * Select `stream` if you don't want to parse response data at all.
   *
   * @default 'auto'
   */
  parseAs?: 'arrayBuffer' | 'auto' | 'blob' | 'formData' | 'json' | 'stream' | 'text';
  /**
   * Should we return only data or multiple fields (data, error, response, etc.)?
   *
   * @default 'fields'
   */
  responseStyle?: ResponseStyle;
  /**
   * Throw an error instead of returning it in the response?
   *
   * @default false
   */
  throwOnError?: T['throwOnError'];
}
interface RequestOptions<TData = unknown, TResponseStyle extends ResponseStyle = 'fields', ThrowOnError extends boolean = boolean, Url extends string = string> extends Config<{
  responseStyle: TResponseStyle;
  throwOnError: ThrowOnError;
}>, Pick<ServerSentEventsOptions<TData>, 'onRequest' | 'onSseError' | 'onSseEvent' | 'sseDefaultRetryDelay' | 'sseMaxRetryAttempts' | 'sseMaxRetryDelay'> {
  /**
   * Any body that you want to add to your request.
   *
   * {@link https://developer.mozilla.org/docs/Web/API/fetch#body}
   */
  body?: unknown;
  path?: Record<string, unknown>;
  query?: Record<string, unknown>;
  /**
   * Security mechanism(s) to use for the request.
   */
  security?: ReadonlyArray<Auth>;
  url: Url;
}
interface ResolvedRequestOptions<TResponseStyle extends ResponseStyle = 'fields', ThrowOnError extends boolean = boolean, Url extends string = string> extends RequestOptions<unknown, TResponseStyle, ThrowOnError, Url> {
  headers: Headers;
  serializedBody?: string;
}
type RequestResult<TData = unknown, TError = unknown, ThrowOnError extends boolean = boolean, TResponseStyle extends ResponseStyle = 'fields'> = ThrowOnError extends true ? Promise<TResponseStyle extends 'data' ? TData extends Record<string, unknown> ? TData[keyof TData] : TData : {
  data: TData extends Record<string, unknown> ? TData[keyof TData] : TData;
  request: Request;
  response: Response;
}> : Promise<TResponseStyle extends 'data' ? (TData extends Record<string, unknown> ? TData[keyof TData] : TData) | undefined : ({
  data: TData extends Record<string, unknown> ? TData[keyof TData] : TData;
  error: undefined;
} | {
  data: undefined;
  error: TError extends Record<string, unknown> ? TError[keyof TError] : TError;
}) & {
  /** request may be undefined, because error may be from building the request object itself */
  request?: Request;
  /** response may be undefined, because error may be from building the request object itself or from a network error */
  response?: Response;
}>;
interface ClientOptions$1 {
  baseUrl?: string;
  responseStyle?: ResponseStyle;
  throwOnError?: boolean;
}
type MethodFn = <TData = unknown, TError = unknown, ThrowOnError extends boolean = false, TResponseStyle extends ResponseStyle = 'fields'>(options: Omit<RequestOptions<TData, TResponseStyle, ThrowOnError>, 'method'>) => RequestResult<TData, TError, ThrowOnError, TResponseStyle>;
type SseFn = <TData = unknown, _TError = unknown, ThrowOnError extends boolean = false, TResponseStyle extends ResponseStyle = 'fields'>(options: Omit<RequestOptions<never, TResponseStyle, ThrowOnError>, 'method'>) => Promise<ServerSentEventsResult<TData>>;
type RequestFn = <TData = unknown, TError = unknown, ThrowOnError extends boolean = false, TResponseStyle extends ResponseStyle = 'fields'>(options: Omit<RequestOptions<TData, TResponseStyle, ThrowOnError>, 'method'> & Pick<Required<RequestOptions<TData, TResponseStyle, ThrowOnError>>, 'method'>) => RequestResult<TData, TError, ThrowOnError, TResponseStyle>;
type BuildUrlFn = <TData extends {
  body?: unknown;
  path?: Record<string, unknown>;
  query?: Record<string, unknown>;
  url: string;
}>(options: TData & Options$1<TData>) => string;
type Client = Client$1<RequestFn, Config, MethodFn, BuildUrlFn, SseFn> & {
  interceptors: Middleware<Request, Response, unknown, ResolvedRequestOptions>;
};
interface TDataShape {
  body?: unknown;
  headers?: unknown;
  path?: unknown;
  query?: unknown;
  url: string;
}
type OmitKeys<T, K> = Pick<T, Exclude<keyof T, K>>;
type Options$1<TData extends TDataShape = TDataShape, ThrowOnError extends boolean = boolean, TResponse = unknown, TResponseStyle extends ResponseStyle = 'fields'> = OmitKeys<RequestOptions<TResponse, TResponseStyle, ThrowOnError>, 'body' | 'path' | 'query' | 'url'> & ([TData] extends [never] ? unknown : Omit<TData, 'url'>);
type ClientOptions = {
  baseUrl: `${string}://${string}` | (string & {});
};
type PrimaryDomain = {
  hostname: string;
  state: 'pending' | 'verified' | 'active';
};
type Generation = number;
type Application = {
  id: string;
  name: string;
  domain: PrimaryDomain;
  url: string;
  status: 'registered' | 'ready';
  activeReleaseId: string | null;
  revision: number;
  tokenGeneration: Generation;
  createdAt: string;
};
type ReleaseStatus = {
  releaseId: string;
  revision: number;
  status: 'applied' | 'pending' | 'failed';
};
type Deployment = {
  application: string;
  releaseId: string;
  revision: number;
  status: 'applied' | 'pending';
  url: string;
  /**
   * Why the deployment failed. May contain text produced by the bundle.
   */
  detail?: string;
};
type TokenIssued = {
  application: Application;
  /**
   * Shown once. A replay cannot recover this secret.
   */
  token: string;
};
type Credentials = {
  email: string;
  password: string;
};
type HealthData = {
  body?: never;
  path?: never;
  query?: never;
  url: '/health';
};
type HealthErrors = {
  /**
   * An unexpected control plane error occurred.
   */
  500: {
    code: 'INTERNAL_ERROR';
    message: string;
    statusCode: 'INTERNAL_SERVER_ERROR';
  };
};
type HealthError = HealthErrors[keyof HealthErrors];
type HealthResponses = {
  /**
   * The request has succeeded.
   */
  200: {
    status: 'ok';
  };
};
type HealthResponse = HealthResponses[keyof HealthResponses];
type ApplicationsListApplicationsData = {
  body?: never;
  path?: never;
  query?: never;
  url: '/v1/apps';
};
type ApplicationsListApplicationsErrors = {
  /**
   * Authentication is missing or invalid.
   */
  401: {
    code: 'UNAUTHORIZED';
    message: string;
    statusCode: 'UNAUTHORIZED';
  };
  /**
   * Access is denied.
   */
  403: {
    code: 'FORBIDDEN';
    message: string;
    statusCode: 'FORBIDDEN';
  };
  /**
   * An unexpected control plane error occurred.
   */
  500: {
    code: 'INTERNAL_ERROR';
    message: string;
    statusCode: 'INTERNAL_SERVER_ERROR';
  };
};
type ApplicationsListApplicationsError = ApplicationsListApplicationsErrors[keyof ApplicationsListApplicationsErrors];
type ApplicationsListApplicationsResponses = {
  /**
   * The request has succeeded.
   */
  200: Array<Application>;
};
type ApplicationsListApplicationsResponse = ApplicationsListApplicationsResponses[keyof ApplicationsListApplicationsResponses];
type ApplicationsGetApplicationData = {
  body?: never;
  path: {
    name: string;
  };
  query?: never;
  url: '/v1/apps/{name}';
};
type ApplicationsGetApplicationErrors = {
  /**
   * The application name is invalid or reserved.
   */
  400: {
    code: 'INVALID_APPLICATION_NAME';
    message: string;
    statusCode: 'BAD_REQUEST';
  };
  /**
   * Authentication is missing or invalid.
   */
  401: {
    code: 'UNAUTHORIZED';
    message: string;
    statusCode: 'UNAUTHORIZED';
  };
  /**
   * Access is denied.
   */
  403: {
    code: 'FORBIDDEN';
    message: string;
    statusCode: 'FORBIDDEN';
  };
  /**
   * No application is registered with this name.
   */
  404: {
    code: 'APPLICATION_NOT_FOUND';
    message: string;
    statusCode: 'NOT_FOUND';
  };
  /**
   * An unexpected control plane error occurred.
   */
  500: {
    code: 'INTERNAL_ERROR';
    message: string;
    statusCode: 'INTERNAL_SERVER_ERROR';
  };
};
type ApplicationsGetApplicationError = ApplicationsGetApplicationErrors[keyof ApplicationsGetApplicationErrors];
type ApplicationsGetApplicationResponses = {
  /**
   * The request has succeeded.
   */
  200: Application;
};
type ApplicationsGetApplicationResponse = ApplicationsGetApplicationResponses[keyof ApplicationsGetApplicationResponses];
type DeploymentsReleaseStatusData = {
  body?: never;
  path: {
    id: string;
  };
  query?: never;
  url: '/v1/releases/{id}';
};
type DeploymentsReleaseStatusErrors = {
  /**
   * Token deployments cannot specify an application or query parameters. The request is invalid.
   */
  400: {
    code: 'UNEXPECTED_PARAMETERS' | 'INVALID_REQUEST';
    message: string;
    statusCode: 'BAD_REQUEST';
  };
  /**
   * Authentication is missing or invalid.
   */
  401: {
    code: 'UNAUTHORIZED';
    message: string;
    statusCode: 'UNAUTHORIZED';
  };
  /**
   * No deployment was found for this release.
   */
  404: {
    code: 'RELEASE_NOT_FOUND';
    message: string;
    statusCode: 'NOT_FOUND';
  };
  /**
   * An unexpected control plane error occurred.
   */
  500: {
    code: 'INTERNAL_ERROR';
    message: string;
    statusCode: 'INTERNAL_SERVER_ERROR';
  };
};
type DeploymentsReleaseStatusError = DeploymentsReleaseStatusErrors[keyof DeploymentsReleaseStatusErrors];
type DeploymentsReleaseStatusResponses = {
  /**
   * Deployment status for this release.
   */
  200: ReleaseStatus;
};
type DeploymentsReleaseStatusResponse = DeploymentsReleaseStatusResponses[keyof DeploymentsReleaseStatusResponses];
type DeploymentsDeployWithTokenData = {
  /**
   * Raw JavaScript ESM bundle, 1 to 1,000,000 bytes.
   */
  body: Blob | File;
  headers: {
    /**
     * Generate one UUID v7 per operation. Reuse it only for an identical retry.
     */
    'Idempotency-Key': string;
    /**
     * Supported dates range from 2021-11-01 to 2026-12-16.
     */
    'X-Compatibility-Date': string;
    /**
     * No flags are supported yet. Omit or leave empty.
     */
    'X-Compatibility-Flags'?: string;
  };
  path?: never;
  query?: never;
  url: '/v1/deploy';
};
type DeploymentsDeployWithTokenErrors = {
  /**
   * Token deployments cannot specify an application or query parameters. The request is invalid. Supply a UUID v7 Idempotency-Key. Update ruli if necessary. Supply a supported date in X-Compatibility-Date. Update ruli if necessary. Compatibility flags are not supported.
   */
  400: {
    code: 'UNEXPECTED_PARAMETERS' | 'INVALID_REQUEST' | 'INVALID_IDEMPOTENCY_KEY' | 'INVALID_COMPATIBILITY_DATE' | 'UNSUPPORTED_COMPATIBILITY_FLAGS';
    message: string;
    statusCode: 'BAD_REQUEST';
  };
  /**
   * Authentication is missing or invalid.
   */
  401: {
    code: 'UNAUTHORIZED';
    message: string;
    statusCode: 'UNAUTHORIZED';
  };
  /**
   * Another deployment of this application was published meanwhile. The previous deployment is not confirmed yet. Finish it with ruli app reconcile. This key was used for another request.
   */
  409: {
    code: 'PUBLICATION_CONFLICT' | 'PUBLICATION_PENDING' | 'IDEMPOTENCY_KEY_CONFLICT';
    message: string;
    statusCode: 'CONFLICT';
  };
  /**
   * The request body is too large.
   */
  413: {
    code: 'PAYLOAD_TOO_LARGE';
    message: string;
    statusCode: 'PAYLOAD_TOO_LARGE';
  };
  /**
   * The request uses an unsupported content type.
   */
  415: {
    code: 'UNSUPPORTED_MEDIA_TYPE';
    message: string;
    statusCode: 'UNSUPPORTED_MEDIA_TYPE';
  };
  /**
   * The deployment bundle must not be empty. Error in your bundle: it cannot be started. Fix the code and deploy again. Error in your bundle: /_platform/health did not return a 2xx response. Fix the code and deploy again. Error in your bundle: /_platform/health did not respond in time. Fix the code and deploy again.
   */
  422: {
    code: 'INVALID_BUNDLE' | 'BUNDLE_REJECTED' | 'HEALTH_CHECK_FAILED' | 'HEALTH_CHECK_TIMEOUT';
    message: string;
    statusCode: 'UNPROCESSABLE_ENTITY';
    /**
     * Why the deployment failed. May contain text produced by the bundle.
     */
    detail?: string;
  };
  /**
   * An unexpected control plane error occurred.
   */
  500: {
    code: 'INTERNAL_ERROR';
    message: string;
    statusCode: 'INTERNAL_SERVER_ERROR';
  };
  /**
   * The release could not be validated. Retry the deployment.
   */
  503: {
    code: 'VALIDATION_UNAVAILABLE';
    message: string;
    statusCode: 'SERVICE_UNAVAILABLE';
    /**
     * Why the deployment failed. May contain text produced by the bundle.
     */
    detail?: string;
  };
};
type DeploymentsDeployWithTokenError = DeploymentsDeployWithTokenErrors[keyof DeploymentsDeployWithTokenErrors];
type DeploymentsDeployWithTokenResponses = {
  /**
   * The release had already been applied.
   */
  200: Deployment;
  /**
   * The release has been applied.
   */
  201: Deployment;
  /**
   * The route is published and awaits confirmation by the Gateway.
   */
  202: Deployment;
};
type DeploymentsDeployWithTokenResponse = DeploymentsDeployWithTokenResponses[keyof DeploymentsDeployWithTokenResponses];
type DeploymentsDeployApplicationData = {
  /**
   * Raw JavaScript ESM bundle, 1 to 1,000,000 bytes.
   */
  body: Blob | File;
  headers: {
    /**
     * Generate one UUID v7 per operation. Reuse it only for an identical retry.
     */
    'Idempotency-Key': string;
    /**
     * Supported dates range from 2021-11-01 to 2026-12-16.
     */
    'X-Compatibility-Date': string;
    /**
     * No flags are supported yet. Omit or leave empty.
     */
    'X-Compatibility-Flags'?: string;
  };
  path: {
    name: string;
  };
  query?: {
    /**
     * Provide at most once. Only true permits registration.
     */
    create?: boolean;
  };
  url: '/v1/apps/{name}/deploy';
};
type DeploymentsDeployApplicationErrors = {
  /**
   * The application name is invalid or reserved. The application name and domain do not form a valid route hostname. The request is invalid. Supply a UUID v7 Idempotency-Key. Update ruli if necessary. Supply a supported date in X-Compatibility-Date. Update ruli if necessary. Compatibility flags are not supported.
   */
  400: {
    code: 'INVALID_APPLICATION_NAME' | 'INVALID_HOSTNAME' | 'INVALID_REQUEST' | 'INVALID_IDEMPOTENCY_KEY' | 'INVALID_COMPATIBILITY_DATE' | 'UNSUPPORTED_COMPATIBILITY_FLAGS';
    message: string;
    statusCode: 'BAD_REQUEST';
  };
  /**
   * Authentication is missing or invalid.
   */
  401: {
    code: 'UNAUTHORIZED';
    message: string;
    statusCode: 'UNAUTHORIZED';
  };
  /**
   * Access is denied.
   */
  403: {
    code: 'FORBIDDEN';
    message: string;
    statusCode: 'FORBIDDEN';
  };
  /**
   * No application is registered with this name.
   */
  404: {
    code: 'APPLICATION_NOT_FOUND';
    message: string;
    statusCode: 'NOT_FOUND';
  };
  /**
   * Another deployment of this application was published meanwhile. The previous deployment is not confirmed yet. Finish it with ruli app reconcile. This key was used for another request.
   */
  409: {
    code: 'PUBLICATION_CONFLICT' | 'PUBLICATION_PENDING' | 'IDEMPOTENCY_KEY_CONFLICT';
    message: string;
    statusCode: 'CONFLICT';
  };
  /**
   * The request body is too large.
   */
  413: {
    code: 'PAYLOAD_TOO_LARGE';
    message: string;
    statusCode: 'PAYLOAD_TOO_LARGE';
  };
  /**
   * The request uses an unsupported content type.
   */
  415: {
    code: 'UNSUPPORTED_MEDIA_TYPE';
    message: string;
    statusCode: 'UNSUPPORTED_MEDIA_TYPE';
  };
  /**
   * The deployment bundle must not be empty. Error in your bundle: it cannot be started. Fix the code and deploy again. Error in your bundle: /_platform/health did not return a 2xx response. Fix the code and deploy again. Error in your bundle: /_platform/health did not respond in time. Fix the code and deploy again.
   */
  422: {
    code: 'INVALID_BUNDLE' | 'BUNDLE_REJECTED' | 'HEALTH_CHECK_FAILED' | 'HEALTH_CHECK_TIMEOUT';
    message: string;
    statusCode: 'UNPROCESSABLE_ENTITY';
    /**
     * Why the deployment failed. May contain text produced by the bundle.
     */
    detail?: string;
  };
  /**
   * An unexpected control plane error occurred.
   */
  500: {
    code: 'INTERNAL_ERROR';
    message: string;
    statusCode: 'INTERNAL_SERVER_ERROR';
  };
  /**
   * The release could not be validated. Retry the deployment.
   */
  503: {
    code: 'VALIDATION_UNAVAILABLE';
    message: string;
    statusCode: 'SERVICE_UNAVAILABLE';
    /**
     * Why the deployment failed. May contain text produced by the bundle.
     */
    detail?: string;
  };
};
type DeploymentsDeployApplicationError = DeploymentsDeployApplicationErrors[keyof DeploymentsDeployApplicationErrors];
type DeploymentsDeployApplicationResponses = {
  /**
   * The release had already been applied.
   */
  200: Deployment;
  /**
   * The release has been applied.
   */
  201: Deployment;
  /**
   * The route is published and awaits confirmation by the Gateway.
   */
  202: Deployment;
};
type DeploymentsDeployApplicationResponse = DeploymentsDeployApplicationResponses[keyof DeploymentsDeployApplicationResponses];
type TokensCreateTokenData = {
  body?: never;
  headers: {
    /**
     * Generate one UUID v7 per operation. Reuse it only for an identical retry.
     */
    'Idempotency-Key': string;
  };
  path: {
    name: string;
  };
  query?: {
    /**
     * Provide at most once. Only true permits registration.
     */
    create?: boolean;
  };
  url: '/v1/apps/{name}/token';
};
type TokensCreateTokenErrors = {
  /**
   * The application name is invalid or reserved. The application name and domain do not form a valid route hostname. The request is invalid. Supply a UUID v7 Idempotency-Key. Update ruli if necessary.
   */
  400: {
    code: 'INVALID_APPLICATION_NAME' | 'INVALID_HOSTNAME' | 'INVALID_REQUEST' | 'INVALID_IDEMPOTENCY_KEY';
    message: string;
    statusCode: 'BAD_REQUEST';
  };
  /**
   * Authentication is missing or invalid.
   */
  401: {
    code: 'UNAUTHORIZED';
    message: string;
    statusCode: 'UNAUTHORIZED';
  };
  /**
   * Access is denied.
   */
  403: {
    code: 'FORBIDDEN';
    message: string;
    statusCode: 'FORBIDDEN';
  };
  /**
   * No application is registered with this name.
   */
  404: {
    code: 'APPLICATION_NOT_FOUND';
    message: string;
    statusCode: 'NOT_FOUND';
  };
  /**
   * A deploy token already exists. Rotate it to issue a new one. This request already created a token. The secret cannot be recovered. Rotate it if a new token is needed. This key was used for another request.
   */
  409: {
    code: 'TOKEN_EXISTS' | 'TOKEN_ALREADY_CREATED' | 'IDEMPOTENCY_KEY_CONFLICT';
    message: string;
    statusCode: 'CONFLICT';
  };
  /**
   * An unexpected control plane error occurred.
   */
  500: {
    code: 'INTERNAL_ERROR';
    message: string;
    statusCode: 'INTERNAL_SERVER_ERROR';
  };
};
type TokensCreateTokenError = TokensCreateTokenErrors[keyof TokensCreateTokenErrors];
type TokensCreateTokenResponses = {
  /**
   * The request has succeeded and a new resource has been created as a result.
   */
  201: TokenIssued;
};
type TokensCreateTokenResponse = TokensCreateTokenResponses[keyof TokensCreateTokenResponses];
type TokensRotateTokenData = {
  body?: never;
  headers: {
    /**
     * Generate one UUID v7 per operation. Reuse it only for an identical retry.
     */
    'Idempotency-Key': string;
    /**
     * Use tokenGeneration from application status. Preserve it across retries.
     */
    'X-Token-Generation': number;
  };
  path: {
    name: string;
  };
  query?: never;
  url: '/v1/apps/{name}/token/rotate';
};
type TokensRotateTokenErrors = {
  /**
   * The application name is invalid or reserved. Supply a UUID v7 Idempotency-Key. Update ruli if necessary. Supply X-Token-Generation from app status. Update ruli if necessary.
   */
  400: {
    code: 'INVALID_APPLICATION_NAME' | 'INVALID_IDEMPOTENCY_KEY' | 'TOKEN_GENERATION_REQUIRED';
    message: string;
    statusCode: 'BAD_REQUEST';
  };
  /**
   * Authentication is missing or invalid.
   */
  401: {
    code: 'UNAUTHORIZED';
    message: string;
    statusCode: 'UNAUTHORIZED';
  };
  /**
   * Access is denied.
   */
  403: {
    code: 'FORBIDDEN';
    message: string;
    statusCode: 'FORBIDDEN';
  };
  /**
   * No application is registered with this name.
   */
  404: {
    code: 'APPLICATION_NOT_FOUND';
    message: string;
    statusCode: 'NOT_FOUND';
  };
  /**
   * Create the first deploy token before rotation. This rotation already completed. The secret cannot be recovered. Rotate again only if a new token is needed. Token generation changed. Check app status before rotating again. This key was used for another request.
   */
  409: {
    code: 'TOKEN_MISSING' | 'TOKEN_ALREADY_ROTATED' | 'TOKEN_GENERATION_CONFLICT' | 'IDEMPOTENCY_KEY_CONFLICT';
    message: string;
    statusCode: 'CONFLICT';
  };
  /**
   * An unexpected control plane error occurred.
   */
  500: {
    code: 'INTERNAL_ERROR';
    message: string;
    statusCode: 'INTERNAL_SERVER_ERROR';
  };
};
type TokensRotateTokenError = TokensRotateTokenErrors[keyof TokensRotateTokenErrors];
type TokensRotateTokenResponses = {
  /**
   * The request has succeeded.
   */
  200: TokenIssued;
};
type TokensRotateTokenResponse = TokensRotateTokenResponses[keyof TokensRotateTokenResponses];
type DeploymentsReconcileData = {
  body?: never;
  headers: {
    /**
     * Generate one UUID v7 per operation. Reuse it only for an identical retry.
     */
    'Idempotency-Key': string;
  };
  path: {
    name: string;
  };
  query?: never;
  url: '/v1/apps/{name}/reconcile';
};
type DeploymentsReconcileErrors = {
  /**
   * The application name is invalid or reserved. The request is invalid. Supply a UUID v7 Idempotency-Key. Update ruli if necessary.
   */
  400: {
    code: 'INVALID_APPLICATION_NAME' | 'INVALID_REQUEST' | 'INVALID_IDEMPOTENCY_KEY';
    message: string;
    statusCode: 'BAD_REQUEST';
  };
  /**
   * Authentication is missing or invalid.
   */
  401: {
    code: 'UNAUTHORIZED';
    message: string;
    statusCode: 'UNAUTHORIZED';
  };
  /**
   * Access is denied.
   */
  403: {
    code: 'FORBIDDEN';
    message: string;
    statusCode: 'FORBIDDEN';
  };
  /**
   * No application is registered with this name.
   */
  404: {
    code: 'APPLICATION_NOT_FOUND';
    message: string;
    statusCode: 'NOT_FOUND';
  };
  /**
   * This application has no deployment yet. Another deployment of this application was published meanwhile. The previous deployment is not confirmed yet. Finish it with ruli app reconcile. This key was used for another request.
   */
  409: {
    code: 'NOTHING_TO_RECONCILE' | 'PUBLICATION_CONFLICT' | 'PUBLICATION_PENDING' | 'IDEMPOTENCY_KEY_CONFLICT';
    message: string;
    statusCode: 'CONFLICT';
  };
  /**
   * Error in your bundle: /_platform/health did not return a 2xx response. Fix the code and deploy again.
   */
  422: {
    code: 'HEALTH_CHECK_FAILED';
    message: string;
    statusCode: 'UNPROCESSABLE_ENTITY';
    /**
     * Why the deployment failed. May contain text produced by the bundle.
     */
    detail?: string;
  };
  /**
   * An unexpected control plane error occurred.
   */
  500: {
    code: 'INTERNAL_ERROR';
    message: string;
    statusCode: 'INTERNAL_SERVER_ERROR';
  };
};
type DeploymentsReconcileError = DeploymentsReconcileErrors[keyof DeploymentsReconcileErrors];
type DeploymentsReconcileResponses = {
  /**
   * The release is applied.
   */
  200: Deployment;
  /**
   * The Gateway has not confirmed it yet.
   */
  202: Deployment;
};
type DeploymentsReconcileResponse = DeploymentsReconcileResponses[keyof DeploymentsReconcileResponses];
type InstallationGetInstallationData = {
  body?: never;
  path?: never;
  query?: never;
  url: '/v1/installation';
};
type InstallationGetInstallationErrors = {
  /**
   * Authentication is missing or invalid.
   */
  401: {
    code: 'UNAUTHORIZED';
    message: string;
    statusCode: 'UNAUTHORIZED';
  };
  /**
   * Access is denied.
   */
  403: {
    code: 'FORBIDDEN';
    message: string;
    statusCode: 'FORBIDDEN';
  };
  /**
   * An unexpected control plane error occurred.
   */
  500: {
    code: 'INTERNAL_ERROR';
    message: string;
    statusCode: 'INTERNAL_SERVER_ERROR';
  };
};
type InstallationGetInstallationError = InstallationGetInstallationErrors[keyof InstallationGetInstallationErrors];
type InstallationGetInstallationResponses = {
  /**
   * The request has succeeded.
   */
  200: {
    controlOrigin: string;
    applicationsDomain: string;
    exampleApplicationUrl: string;
    dnsStatus: 'unverified';
    tlsStatus: 'unverified';
    revision: number;
  };
};
type InstallationGetInstallationResponse = InstallationGetInstallationResponses[keyof InstallationGetInstallationResponses];
type InstallationUpdateInstallationData = {
  body: {
    controlOrigin?: string;
    applicationsDomain?: string;
    revision: number;
  };
  path?: never;
  query?: never;
  url: '/v1/installation';
};
type InstallationUpdateInstallationErrors = {
  /**
   * The request is invalid.
   */
  400: {
    code: 'INVALID_REQUEST';
    message: string;
    statusCode: 'BAD_REQUEST';
  };
  /**
   * Authentication is missing or invalid.
   */
  401: {
    code: 'UNAUTHORIZED';
    message: string;
    statusCode: 'UNAUTHORIZED';
  };
  /**
   * Access is denied.
   */
  403: {
    code: 'FORBIDDEN';
    message: string;
    statusCode: 'FORBIDDEN';
  };
  /**
   * Installation settings changed. Reload them and retry. Control origin conflicts with the fixed installation origin.
   */
  409: {
    code: 'INSTALLATION_REVISION_CONFLICT' | 'INSTALLATION_ORIGIN_CONFLICT';
    message: string;
    statusCode: 'CONFLICT';
  };
  /**
   * The request body is too large.
   */
  413: {
    code: 'PAYLOAD_TOO_LARGE';
    message: string;
    statusCode: 'PAYLOAD_TOO_LARGE';
  };
  /**
   * Applications domain is invalid or overlaps the control hostname.
   */
  422: {
    code: 'INSTALLATION_DOMAIN_INVALID';
    message: string;
    statusCode: 'UNPROCESSABLE_ENTITY';
  };
  /**
   * An unexpected control plane error occurred.
   */
  500: {
    code: 'INTERNAL_ERROR';
    message: string;
    statusCode: 'INTERNAL_SERVER_ERROR';
  };
};
type InstallationUpdateInstallationError = InstallationUpdateInstallationErrors[keyof InstallationUpdateInstallationErrors];
type InstallationUpdateInstallationResponses = {
  /**
   * The request has succeeded.
   */
  200: {
    controlOrigin: string;
    applicationsDomain: string;
    exampleApplicationUrl: string;
    dnsStatus: 'unverified';
    tlsStatus: 'unverified';
    revision: number;
  };
};
type InstallationUpdateInstallationResponse = InstallationUpdateInstallationResponses[keyof InstallationUpdateInstallationResponses];
type SessionsSignInData = {
  body: Credentials;
  path?: never;
  query?: never;
  url: '/api/auth/sign-in/email';
};
type SessionsSignInErrors = {
  /**
   * The request is invalid.
   */
  400: {
    code: 'INVALID_REQUEST';
    message: string;
    statusCode: 'BAD_REQUEST';
  };
  /**
   * Authentication is missing or invalid.
   */
  401: {
    code: 'UNAUTHORIZED';
    message: string;
    statusCode: 'UNAUTHORIZED';
  };
  /**
   * Access is denied.
   */
  403: {
    code: 'FORBIDDEN';
    message: string;
    statusCode: 'FORBIDDEN';
  };
  /**
   * No endpoint matches this HTTP method and path.
   */
  404: {
    code: 'ENDPOINT_NOT_FOUND';
    message: string;
    statusCode: 'NOT_FOUND';
  };
  /**
   * Control origin conflicts with the fixed installation origin.
   */
  409: {
    code: 'INSTALLATION_ORIGIN_CONFLICT';
    message: string;
    statusCode: 'CONFLICT';
  };
  /**
   * The request body is too large.
   */
  413: {
    code: 'PAYLOAD_TOO_LARGE';
    message: string;
    statusCode: 'PAYLOAD_TOO_LARGE';
  };
  /**
   * The request uses an unsupported content type.
   */
  415: {
    code: 'UNSUPPORTED_MEDIA_TYPE';
    message: string;
    statusCode: 'UNSUPPORTED_MEDIA_TYPE';
  };
  /**
   * The authentication request could not be processed. Applications domain cannot be derived automatically. Provide an explicit apps-domain credential file. Applications domain is invalid or overlaps the control hostname.
   */
  422: {
    code: 'INVALID_AUTH_INPUT' | 'APPLICATIONS_DOMAIN_REQUIRED' | 'INSTALLATION_DOMAIN_INVALID';
    message: string;
    statusCode: 'UNPROCESSABLE_ENTITY';
  };
  /**
   * Too many requests. Try again later.
   */
  429: {
    code: 'TOO_MANY_REQUESTS';
    message: string;
    statusCode: 'TOO_MANY_REQUESTS';
  };
  /**
   * An unexpected control plane error occurred.
   */
  500: {
    code: 'INTERNAL_ERROR';
    message: string;
    statusCode: 'INTERNAL_SERVER_ERROR';
  };
  /**
   * Authentication is temporarily unavailable.
   */
  503: {
    code: 'AUTH_UNAVAILABLE';
    message: string;
    statusCode: 'SERVICE_UNAVAILABLE';
  };
};
type SessionsSignInError = SessionsSignInErrors[keyof SessionsSignInErrors];
type SessionsSignInResponses = {
  /**
   * The request has succeeded.
   */
  200: {
    status: 'authenticated';
    firstLogin: boolean;
    installation: {
      controlOrigin: string;
      applicationsDomain: string;
      exampleApplicationUrl: string;
      dnsStatus: 'unverified';
      tlsStatus: 'unverified';
      revision: number;
    };
  };
};
type SessionsSignInResponse = SessionsSignInResponses[keyof SessionsSignInResponses];
type SessionsSignOutData = {
  body?: never;
  path?: never;
  query?: never;
  url: '/api/auth/sign-out';
};
type SessionsSignOutErrors = {
  /**
   * The request is invalid.
   */
  400: {
    code: 'INVALID_REQUEST';
    message: string;
    statusCode: 'BAD_REQUEST';
  };
  /**
   * Authentication is missing or invalid.
   */
  401: {
    code: 'UNAUTHORIZED';
    message: string;
    statusCode: 'UNAUTHORIZED';
  };
  /**
   * Access is denied.
   */
  403: {
    code: 'FORBIDDEN';
    message: string;
    statusCode: 'FORBIDDEN';
  };
  /**
   * No endpoint matches this HTTP method and path.
   */
  404: {
    code: 'ENDPOINT_NOT_FOUND';
    message: string;
    statusCode: 'NOT_FOUND';
  };
  /**
   * The request body is too large.
   */
  413: {
    code: 'PAYLOAD_TOO_LARGE';
    message: string;
    statusCode: 'PAYLOAD_TOO_LARGE';
  };
  /**
   * The request uses an unsupported content type.
   */
  415: {
    code: 'UNSUPPORTED_MEDIA_TYPE';
    message: string;
    statusCode: 'UNSUPPORTED_MEDIA_TYPE';
  };
  /**
   * The authentication request could not be processed.
   */
  422: {
    code: 'INVALID_AUTH_INPUT';
    message: string;
    statusCode: 'UNPROCESSABLE_ENTITY';
  };
  /**
   * Too many requests. Try again later.
   */
  429: {
    code: 'TOO_MANY_REQUESTS';
    message: string;
    statusCode: 'TOO_MANY_REQUESTS';
  };
  /**
   * An unexpected control plane error occurred.
   */
  500: {
    code: 'INTERNAL_ERROR';
    message: string;
    statusCode: 'INTERNAL_SERVER_ERROR';
  };
  /**
   * Authentication is temporarily unavailable.
   */
  503: {
    code: 'AUTH_UNAVAILABLE';
    message: string;
    statusCode: 'SERVICE_UNAVAILABLE';
  };
};
type SessionsSignOutError = SessionsSignOutErrors[keyof SessionsSignOutErrors];
type SessionsSignOutResponses = {
  /**
   * The request has succeeded.
   */
  200: {
    success: true;
  };
};
type SessionsSignOutResponse = SessionsSignOutResponses[keyof SessionsSignOutResponses];
type SessionsGetSessionData = {
  body?: never;
  path?: never;
  query?: never;
  url: '/api/auth/get-session';
};
type SessionsGetSessionErrors = {
  /**
   * Authentication is missing or invalid.
   */
  401: {
    code: 'UNAUTHORIZED';
    message: string;
    statusCode: 'UNAUTHORIZED';
  };
  /**
   * Access is denied.
   */
  403: {
    code: 'FORBIDDEN';
    message: string;
    statusCode: 'FORBIDDEN';
  };
  /**
   * An unexpected control plane error occurred.
   */
  500: {
    code: 'INTERNAL_ERROR';
    message: string;
    statusCode: 'INTERNAL_SERVER_ERROR';
  };
};
type SessionsGetSessionError = SessionsGetSessionErrors[keyof SessionsGetSessionErrors];
type SessionsGetSessionResponses = {
  /**
   * The request has succeeded.
   */
  200: {
    user: {
      email: string;
    };
    session: {
      expiresAt: string;
    };
  };
};
type SessionsGetSessionResponse = SessionsGetSessionResponses[keyof SessionsGetSessionResponses];
type Options<TData extends TDataShape = TDataShape, ThrowOnError extends boolean = boolean, TResponse = unknown> = Options$1<TData, ThrowOnError, TResponse> & {
  /**
   * You can provide a client instance returned by `createClient()` instead of
   * individual options. This might be also useful if you want to implement a
   * custom client.
   */
  client?: Client;
  /**
   * You can pass arbitrary values through the `meta` object. This can be
   * used to access values that aren't defined as part of the SDK function.
   */
  meta?: keyof ClientMeta extends never ? Record<string, unknown> : ClientMeta;
};
/**
 * Check Control availability
 */
export declare const health: <ThrowOnError extends boolean = false>(options?: Options<HealthData, ThrowOnError>) => RequestResult<HealthResponses, HealthErrors, ThrowOnError>;
/**
 * List applications
 */
export declare const applicationsListApplications: <ThrowOnError extends boolean = false>(options?: Options<ApplicationsListApplicationsData, ThrowOnError>) => RequestResult<ApplicationsListApplicationsResponses, ApplicationsListApplicationsErrors, ThrowOnError>;
/**
 * Get application status
 */
export declare const applicationsGetApplication: <ThrowOnError extends boolean = false>(options: Options<ApplicationsGetApplicationData, ThrowOnError>) => RequestResult<ApplicationsGetApplicationResponses, ApplicationsGetApplicationErrors, ThrowOnError>;
/**
 * Read the latest deployment of a release owned by the token's application
 */
export declare const deploymentsReleaseStatus: <ThrowOnError extends boolean = false>(options: Options<DeploymentsReleaseStatusData, ThrowOnError>) => RequestResult<DeploymentsReleaseStatusResponses, DeploymentsReleaseStatusErrors, ThrowOnError>;
/**
 * Submit an ESM bundle for the token's application
 */
export declare const deploymentsDeployWithToken: <ThrowOnError extends boolean = false>(options: Options<DeploymentsDeployWithTokenData, ThrowOnError>) => RequestResult<DeploymentsDeployWithTokenResponses, DeploymentsDeployWithTokenErrors, ThrowOnError>;
/**
 * Submit an ESM bundle as an operator
 */
export declare const deploymentsDeployApplication: <ThrowOnError extends boolean = false>(options: Options<DeploymentsDeployApplicationData, ThrowOnError>) => RequestResult<DeploymentsDeployApplicationResponses, DeploymentsDeployApplicationErrors, ThrowOnError>;
/**
 * Issue the first deploy token
 */
export declare const tokensCreateToken: <ThrowOnError extends boolean = false>(options: Options<TokensCreateTokenData, ThrowOnError>) => RequestResult<TokensCreateTokenResponses, TokensCreateTokenErrors, ThrowOnError>;
/**
 * Replace the token and revoke the previous credential
 */
export declare const tokensRotateToken: <ThrowOnError extends boolean = false>(options: Options<TokensRotateTokenData, ThrowOnError>) => RequestResult<TokensRotateTokenResponses, TokensRotateTokenErrors, ThrowOnError>;
/**
 * Publish the saved deployment again and confirm it
 */
export declare const deploymentsReconcile: <ThrowOnError extends boolean = false>(options: Options<DeploymentsReconcileData, ThrowOnError>) => RequestResult<DeploymentsReconcileResponses, DeploymentsReconcileErrors, ThrowOnError>;
/**
 * Get installation addresses, domain readiness and revision
 */
export declare const installationGetInstallation: <ThrowOnError extends boolean = false>(options?: Options<InstallationGetInstallationData, ThrowOnError>) => RequestResult<InstallationGetInstallationResponses, InstallationGetInstallationErrors, ThrowOnError>;
/**
 * Change the control origin or applications domain with optimistic locking
 */
export declare const installationUpdateInstallation: <ThrowOnError extends boolean = false>(options: Options<InstallationUpdateInstallationData, ThrowOnError>) => RequestResult<InstallationUpdateInstallationResponses, InstallationUpdateInstallationErrors, ThrowOnError>;
/**
 * Sign in and obtain a secure operator cookie
 */
export declare const sessionsSignIn: <ThrowOnError extends boolean = false>(options: Options<SessionsSignInData, ThrowOnError>) => RequestResult<SessionsSignInResponses, SessionsSignInErrors, ThrowOnError>;
/**
 * Revoke the session and expire its cookie
 */
export declare const sessionsSignOut: <ThrowOnError extends boolean = false>(options?: Options<SessionsSignOutData, ThrowOnError>) => RequestResult<SessionsSignOutResponses, SessionsSignOutErrors, ThrowOnError>;
/**
 * Inspect the current operator session
 */
export declare const sessionsGetSession: <ThrowOnError extends boolean = false>(options?: Options<SessionsGetSessionData, ThrowOnError>) => RequestResult<SessionsGetSessionResponses, SessionsGetSessionErrors, ThrowOnError>;
export type { Application, ApplicationsGetApplicationData, ApplicationsGetApplicationError, ApplicationsGetApplicationErrors, ApplicationsGetApplicationResponse, ApplicationsGetApplicationResponses, ApplicationsListApplicationsData, ApplicationsListApplicationsError, ApplicationsListApplicationsErrors, ApplicationsListApplicationsResponse, ApplicationsListApplicationsResponses, ClientOptions, Credentials, Deployment, DeploymentsDeployApplicationData, DeploymentsDeployApplicationError, DeploymentsDeployApplicationErrors, DeploymentsDeployApplicationResponse, DeploymentsDeployApplicationResponses, DeploymentsDeployWithTokenData, DeploymentsDeployWithTokenError, DeploymentsDeployWithTokenErrors, DeploymentsDeployWithTokenResponse, DeploymentsDeployWithTokenResponses, DeploymentsReconcileData, DeploymentsReconcileError, DeploymentsReconcileErrors, DeploymentsReconcileResponse, DeploymentsReconcileResponses, DeploymentsReleaseStatusData, DeploymentsReleaseStatusError, DeploymentsReleaseStatusErrors, DeploymentsReleaseStatusResponse, DeploymentsReleaseStatusResponses, Generation, HealthData, HealthError, HealthErrors, HealthResponse, HealthResponses, InstallationGetInstallationData, InstallationGetInstallationError, InstallationGetInstallationErrors, InstallationGetInstallationResponse, InstallationGetInstallationResponses, InstallationUpdateInstallationData, InstallationUpdateInstallationError, InstallationUpdateInstallationErrors, InstallationUpdateInstallationResponse, InstallationUpdateInstallationResponses, Options, PrimaryDomain, ReleaseStatus, SessionsGetSessionData, SessionsGetSessionError, SessionsGetSessionErrors, SessionsGetSessionResponse, SessionsGetSessionResponses, SessionsSignInData, SessionsSignInError, SessionsSignInErrors, SessionsSignInResponse, SessionsSignInResponses, SessionsSignOutData, SessionsSignOutError, SessionsSignOutErrors, SessionsSignOutResponse, SessionsSignOutResponses, TokenIssued, TokensCreateTokenData, TokensCreateTokenError, TokensCreateTokenErrors, TokensCreateTokenResponse, TokensCreateTokenResponses, TokensRotateTokenData, TokensRotateTokenError, TokensRotateTokenErrors, TokensRotateTokenResponse, TokensRotateTokenResponses };