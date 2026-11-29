import 'reflect-metadata';
import { applyTestEnv } from './env.js';

// Every test file starts from a complete, valid environment so modules that validate it on import
// (AppModule) can load. Tests that need a different environment change process.env and restore it.
applyTestEnv();
