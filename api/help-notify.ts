import { createWebHandler } from '../src/server/core/http';
import { handleHelpNotify } from '../src/server/core/helpNotify';

const handler = createWebHandler(handleHelpNotify);
export { handler as POST, handler as OPTIONS };
