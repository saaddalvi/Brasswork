// What the commands print while a model is drafting, which takes a while.

const PROGRESS_EVERY = 10; // drafts

export const progress = {
  onFailure: (id, reason) => console.error(`${id}: used the offline draft (${reason})`),
  onProgress: (done, total) => {
    if (done % PROGRESS_EVERY === 0 || done === total) console.error(`Drafted ${done} of ${total}`);
  },
};
