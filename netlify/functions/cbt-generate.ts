import { createWebHandler } from '../../src/server/core/http';
import { handleCbtGenerate } from '../../src/server/core/cbtGenerate';

export default createWebHandler(handleCbtGenerate);
