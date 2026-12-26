import { CallHandler, ExecutionContext, Injectable, Logger, NestInterceptor } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { Observable, tap } from 'rxjs';

/** One structured line per request. Logs method, route and timing only: never bodies, headers or tokens. */
@Injectable()
export class LoggingInterceptor implements NestInterceptor {
  private log = new Logger('http');
  intercept(ctx: ExecutionContext, next: CallHandler): Observable<unknown> {
    const req = ctx.switchToHttp().getRequest(), res = ctx.switchToHttp().getResponse(), t = Date.now(), id = randomUUID().slice(0, 8);
    res.setHeader('x-request-id', id);
    const done = (status: number) => this.log.log(JSON.stringify({ id, method: req.method, route: req.route?.path ?? req.url.split('?')[0], status, ms: Date.now() - t }));
    return next.handle().pipe(tap({ next: () => done(res.statusCode), error: (e) => done(e?.status ?? 500) }));
  }
}
