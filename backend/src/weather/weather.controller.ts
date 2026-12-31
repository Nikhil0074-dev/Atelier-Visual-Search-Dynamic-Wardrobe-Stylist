import { BadRequestException, Controller, Get, Query, UseGuards } from '@nestjs/common';
import { z } from 'zod';
import { JwtAuthGuard } from '../auth/jwt.strategy';
import { WeatherService } from './weather.service';

const Coords = z.object({ lat: z.coerce.number().min(-90).max(90), lon: z.coerce.number().min(-180).max(180) });
const coords = (q: unknown) => { const r = Coords.safeParse(q); if (!r.success) throw new BadRequestException('lat and lon are required.'); return r.data; };

@UseGuards(JwtAuthGuard) // API credentials stay on the server; clients never see the OpenWeather key
@Controller('weather')
export class WeatherController {
  constructor(private w: WeatherService) {}
  @Get('current') async current(@Query() q: unknown) {
    const { lat, lon } = coords(q); const { hourly, daily, ...rest } = (await this.w.get(lat, lon)) as any; return rest;
  }
  @Get('forecast') forecast(@Query() q: unknown) { const { lat, lon } = coords(q); return this.w.get(lat, lon); }
  @Get('locations') locations(@Query('q') q = '') { return this.w.locations(String(q).slice(0, 80)); }
}
