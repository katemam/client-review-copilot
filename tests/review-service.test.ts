import { createMemoryRepository } from "@/server/repo/memory";
import { repositoryContract } from "./contract";

repositoryContract("memory backend", () => createMemoryRepository());
