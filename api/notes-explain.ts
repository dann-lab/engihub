import { createWebHandler } from '../src/server/core/http';
import { handleNotesExplain } from '../src/server/core/notesExplain';

const handler = createWebHandler(handleNotesExplain);
export { handler as POST, handler as OPTIONS };
