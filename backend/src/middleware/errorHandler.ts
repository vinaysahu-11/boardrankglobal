import { NextFunction, Request, Response } from 'express'

export function notFoundHandler(request: Request, response: Response): void {
  response.status(404).json({
    error: 'Not Found',
    path: request.originalUrl,
  })
}

export function errorHandler(
  error: Error & { status?: number; statusCode?: number; type?: string },
  _request: Request,
  response: Response,
  _next: NextFunction,
): void {
  const status = error.status || error.statusCode || (error.type === 'entity.too.large' ? 413 : 500)
  response.status(status).json({
    error:
      error.type === 'entity.too.large'
        ? 'Uploaded certificate exceeds the 10 MB size limit.'
        : error.message || 'Internal Server Error',
  })
}
