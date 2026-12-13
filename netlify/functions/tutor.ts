import { createWebHandler } from '../../src/server/core/http';
import { handleTutor } from '../../src/server/core/tutor';

export default createWebHandler(handleTutor);
