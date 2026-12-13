import { createWebHandler } from '../src/server/core/http';
import { handleSiwesMatch } from '../src/server/core/siwesMatch';

const handler = createWebHandler(handleSiwesMatch);
export { handler as POST, handler as OPTIONS };
