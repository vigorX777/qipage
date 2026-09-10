export interface AdapterExecutionResult {
  success: boolean;
  status: 'submitted' | 'need_login' | 'input_not_found' | 'already_submitted' | 'timeout' | 'error';
  message?: string;
}

export type AdapterFn = (query: string, taskId: string) => Promise<AdapterExecutionResult>;
