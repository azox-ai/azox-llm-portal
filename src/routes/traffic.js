import { requireAdmin } from './admin.js';
import { buildTraffic, isPeriod } from '../services/traffic/view.js';

export default async function trafficRoutes(app, { db, config }) {
  app.get('/api/admin/traffic', async (request, reply) => {
    if (!requireAdmin(request, reply)) return reply;
    const { period = '1h', tz = '0' } = request.query;
    // Minutes east of UTC, so that daily bars start at the viewer's midnight.
    const tzOffsetMinutes = Number(tz);
    if (!isPeriod(period) || !Number.isInteger(tzOffsetMinutes) || Math.abs(tzOffsetMinutes) > 14 * 60) {
      return reply.code(400).send({ error: 'Invalid period or time zone' });
    }
    reply.header('cache-control', 'no-store');
    const { names, localaiModels } = config.traffic;
    return buildTraffic(db, { period, tzOffsetMinutes, names, localaiModels });
  });
}
