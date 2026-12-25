type CleanupTask = () => Promise<void>;

export type Cleanup = ReturnType<typeof createCleanup>;

export function createCleanup() {
  const tasks: CleanupTask[] = [];

  return {
    add(task: CleanupTask): void {
      tasks.push(task);
    },
    async run(): Promise<void> {
      const errors: unknown[] = [];
      let task = tasks.pop();
      while (task !== undefined) {
        try {
          await task();
        } catch (error) {
          errors.push(error);
        }
        task = tasks.pop();
      }
      if (errors.length > 0) {
        throw new AggregateError(errors, `Cleanup failed: ${errors.map(String).join("; ")}`);
      }
    },
  };
}
