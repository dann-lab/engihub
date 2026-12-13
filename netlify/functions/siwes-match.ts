import { createWebHandler } from '../../src/server/core/http';
import { handleSiwesMatch } from '../../src/server/core/siwesMatch';

export default createWebHandler(handleSiwesMatch);
