import type { StoredArtifact } from "../domain/artifact.ts";
import type { Artifact } from "./artifact.ts";
import type { ArtifactFiles, ArtifactRepository } from "./ports.ts";

export class ArtifactService {
  readonly #files: ArtifactFiles;
  readonly #repository: ArtifactRepository;

  constructor(files: ArtifactFiles, repository: ArtifactRepository) {
    this.#files = files;
    this.#repository = repository;
  }

  // The file comes first, so a record never points at a missing bundle.
  // Repeating the call completes a save that stopped between the two.
  async save(artifact: Artifact): Promise<StoredArtifact> {
    await this.#files.write(artifact);

    return this.#repository.record(artifact.hash, artifact.bytes.byteLength);
  }
}
