import { Module } from '@nestjs/common';
import { ScriptStep } from './script.step.js';

/** The worker's step handlers; each registers itself on the VideoWorker at startup. */
@Module({ providers: [ScriptStep] })
export class StepsModule {}
