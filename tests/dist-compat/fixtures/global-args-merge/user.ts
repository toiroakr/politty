// Exercises the documented "Pattern 3" GlobalArgs augmentation and the Deps
// augmentation: both must merge on the "politty" module into the args type
// that defineCommand's run callback receives.
import { defineCommand } from "politty";
import { z } from "zod";

declare module "politty" {
  interface GlobalArgs {
    verbose: boolean;
  }
  interface Deps {
    now: () => number;
  }
}

defineCommand({
  name: "t",
  args: z.object({ n: z.string() }),
  run: (args) => {
    const v: boolean = args.verbose;
    const n: string = args.n;
    const now: (() => number) | undefined = args.$deps?.now;
    return [v, n, now];
  },
});
