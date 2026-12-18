import { createMemoryRepositories } from "../../src/repositories/memory";
import { repositoryContract } from "./repositories.contract";

repositoryContract("memory", () => createMemoryRepositories());
