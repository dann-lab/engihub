import { createWebHandler } from '../../src/server/core/http';
import { handleNotesChat } from '../../src/server/core/notesChat';

export default createWebHandler(handleNotesChat);
