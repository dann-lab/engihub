import { createWebHandler } from '../src/server/core/http';
import { handleCbtGenerate } from '../src/server/core/cbtGenerate';

const handler = createWebHandler(handleCbtGenerate);
export { handler as POST, handler as OPTIONS };
