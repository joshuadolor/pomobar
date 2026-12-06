import type { ClockPort } from "@application/ports";

export class NodeClock implements ClockPort {
  now(): number {
    return Date.now();
  }
}
