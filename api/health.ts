import { handleHealth } from '../src/server/core/health';
import { createWebHandler } from '../src/server/core/http';

const handler = createWebHandler(handleHealth, {
  allowedMethods: ['GET', 'POST'],
  requireJsonOnPost: false,
});

export { handler as GET, handler as POST, handler as OPTIONS };
