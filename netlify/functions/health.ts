import { handleHealth } from '../../src/server/core/health';
import { createWebHandler } from '../../src/server/core/http';

export default createWebHandler(handleHealth, {
  allowedMethods: ['GET', 'POST'],
  requireJsonOnPost: false,
});
