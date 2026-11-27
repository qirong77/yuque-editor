import type { Library } from '../model';
import type { Batch, Workspace } from './types';

/**
 * The storage boundary of the workspace.
 *
 * The editor and the knowledge base only ever talk to this interface, so a
 * host can keep everything in IndexedDB (the default), call a REST backend,
 * or store documents in a file system bridge. A remote implementation only
 * has to translate `Batch` into its own requests: entries, book patches,
 * templates, versions and the active book.
 */
export interface WorkspaceAdapter {
  /** Reads the whole workspace once, seeding it on first use. */
  load(seed: Library): Promise<Workspace>;
  /** Commits one atomic batch of changes. */
  commit(batch: Batch): Promise<void>;
  /** Releases the underlying connection, if any. */
  close?(): void;
}
