import { createWebHandler } from '../src/server/core/http';
import { handleNotesChat } from '../src/server/core/notesChat';

const handler = createWebHandler(handleNotesChat);
export { handler as POST, handler as OPTIONS };
