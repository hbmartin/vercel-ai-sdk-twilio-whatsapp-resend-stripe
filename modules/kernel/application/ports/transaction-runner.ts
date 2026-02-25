export interface TransactionRunner<Context> {
	run: <Result>(
		operation: (context: Context) => Promise<Result>,
	) => Promise<Result>;
}
