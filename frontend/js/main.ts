// What the front page does: the rat and the dice. Both load when first asked for.
import { MeatGameToggle } from './managers/meat-game.js';

MeatGameToggle.init();

const dice = document.getElementById('dice-toggle');
let game: Promise<typeof import('./background-animation.js')> | null = null;
dice?.addEventListener('click', async () => {
  dice.setAttribute('aria-busy', 'true');
  try {
    const { DiceGame } = await (game ??= import('./background-animation.js'));
    DiceGame.init();
    DiceGame.roll();
  } catch (error) {
    game = null;
    console.error('Could not load the dice:', error);
  } finally {
    dice.removeAttribute('aria-busy');
  }
});
