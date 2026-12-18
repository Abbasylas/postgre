import { createMemoryRepositories } from "@/server/repositories/memory";
import { repositoryContract } from "./repositories.contract";

repositoryContract("memory", () => createMemoryRepositories());
