export type Test = {
  input: string;
  expected: string;
  marks: number;
  hidden: boolean;
};
export type Grade = { verdicts: boolean[]; score: number };

export type GradingProvider = {
  // Resolve null when the program cannot be graded. Throw on a service failure.
  grade(source: string, tests: Test[]): Promise<Grade | null>;
};

// Recorded stdout from the demo programs. Never execute submitted code in the Worker.
export const simulator: GradingProvider = {
  async grade(source, tests) {
    const recordings = new Map([
      ["print(input()[::-1].lower())", ["cba\n", "sbal\n"]],
      ["print(input()[::-1])", ["cba\n", "sbaL\n"]],
      ["print(input()[::-1], end='')", ["cba", "sbaL"]],
      ["print(int(input()) ** 2)", ["16\n", "49\n"]],
      ["print(len(input().split()))", ["2\n", "3\n"]],
      ["print(input())", ["abc\n", "Labs\n"]],
    ]);
    const outputs = recordings.get(source.trim());
    if (!outputs) return null;
    const verdicts = tests.map((test, i) => test.expected === outputs[i]);
    const score = tests.reduce(
      (sum, test, i) => sum + (verdicts[i] ? test.marks : 0),
      0,
    );
    return { verdicts, score };
  },
};
