export interface ValidationErrorDetail {
  field: string;
  message: string;
}

export interface ApiError {
  status: number;
  title: string;
  detail?: string;
  code?: string;
  traceId?: string;
  type?: string;
  instance?: string;
  errors?: ValidationErrorDetail[];
  timestamp?: string;
}

export function parseHttpError(status: number, errorBody: unknown): ApiError {
  if (status === 0) {
    return {
      status: 0,
      title: 'Network Error',
      detail: 'Unable to reach the server. Please check your network connection and try again.',
      code: 'NETWORK_UNREACHABLE',
      timestamp: new Date().toISOString(),
    };
  }

  if (typeof errorBody === 'object' && errorBody !== null) {
    const err = errorBody as Record<string, unknown>;
    return {
      status,
      title: (err['title'] as string) || getDefaultTitleForStatus(status),
      detail: (err['detail'] as string) || (err['message'] as string),
      code: (err['errorCode'] as string | undefined) || (err['code'] as string | undefined),
      traceId: (err['traceId'] as string | undefined) || (err['trace_id'] as string | undefined),
      type: err['type'] as string | undefined,
      instance: err['instance'] as string | undefined,
      errors: err['errors'] as ValidationErrorDetail[] | undefined,
      timestamp: new Date().toISOString(),
    };
  }

  return {
    status,
    title: getDefaultTitleForStatus(status),
    detail: typeof errorBody === 'string' && errorBody.length > 0 ? errorBody : undefined,
    timestamp: new Date().toISOString(),
  };
}

function getDefaultTitleForStatus(status: number): string {
  switch (status) {
    case 0:
      return 'Network Error';
    case 400:
      return 'Bad Request';
    case 401:
      return 'Unauthorized';
    case 403:
      return 'Forbidden';
    case 404:
      return 'Not Found';
    case 408:
      return 'Request Timeout';
    case 409:
      return 'Conflict';
    case 412:
      return 'Precondition Failed';
    case 422:
      return 'Validation Failed';
    case 429:
      return 'Too Many Requests';
    case 500:
      return 'Internal Server Error';
    default:
      return 'Unexpected Error';
  }
}
