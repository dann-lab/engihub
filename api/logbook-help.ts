import { createWebHandler } from '../src/server/core/http';
import { handleLogbookHelp } from '../src/server/core/logbookHelp';

const handler = createWebHandler(handleLogbookHelp);
export { handler as POST, handler as OPTIONS };
