// The state the machine figure opens in.
//   node opening.ts > ../../../../../src/figures/systems/research/design-principles/locality-principle/machine/opening.json
import { programs } from "../../../../../src/figures/systems/research/design-principles/locality-principle/machine/programs.node.ts";
import { opened } from "../../../../../src/figures/systems/research/design-principles/locality-principle/machine/session.ts";

console.log(JSON.stringify(opened(programs).view()));
