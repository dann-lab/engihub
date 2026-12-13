import { createWebHandler } from '../src/server/core/http';
import { handleTutor } from '../src/server/core/tutor';

const handler = createWebHandler(handleTutor);
export { handler as POST, handler as OPTIONS };
