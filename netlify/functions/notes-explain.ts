import { createWebHandler } from '../../src/server/core/http';
import { handleNotesExplain } from '../../src/server/core/notesExplain';

export default createWebHandler(handleNotesExplain);
