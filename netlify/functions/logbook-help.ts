import { createWebHandler } from '../../src/server/core/http';
import { handleLogbookHelp } from '../../src/server/core/logbookHelp';

export default createWebHandler(handleLogbookHelp);
