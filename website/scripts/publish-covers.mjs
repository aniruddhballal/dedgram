import { fileURLToPath } from 'node:url';
import { publishCollections } from '../lib/collection-publication.mjs';
await publishCollections(fileURLToPath(new URL('../', import.meta.url)));
