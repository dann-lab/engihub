import { createWebHandler } from '../../src/server/core/http';
import { handleHelpNotify } from '../../src/server/core/helpNotify';

export default createWebHandler(handleHelpNotify);
