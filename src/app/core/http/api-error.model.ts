export interface ValidationErrorDetail {
  field: string;
  message: string;
}

export interface ApiError {
  status: number;
  title: string;
  detail?: string;
  code?: string;
  errors?: ValidationErrorDetail[];
  timestamp?: string;
}

export function parseHttpError(status: number, errorBody: unknown): ApiError {
  if (typeof errorBody === 'object' && errorBody !== null) {
    const err = errorBody as Record<string, unknown>;
    return {
      status,
      title: (err['title'] as string) || getDefaultTitleForStatus(status),
      detail: (err['detail'] as string) || (err['message'] as string),
      code: err['code'] as string,
      errors: err['errors'] as ValidationErrorDetail[],
      timestamp: new Date().toISOString(),
    };
  }

  return {
    status,
    title: getDefaultTitleForStatus(status),
    detail: typeof errorBody === 'string' ? errorBody : undefined,
    timestamp: new Date().toISOString(),
  };
}

function getDefaultTitleForStatus(status: number): string {
  switch (status) {
    case 400:
      return 'Bad Request';
    case 401:
      return 'Unauthorized';
    case 403:
      return 'Forbidden';
    case 404:
      return 'Not Found';
    case 409:
      return 'Conflict';
    case 422:
      return 'Validation Failed';
    case 500:
      return 'Internal Server Error';
    default:
      return 'Unexpected Error';
  }
}
