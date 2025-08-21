// A simple logger utility for structured logging.

export const logger = {
  /**
   * Logs an error message to the console with a timestamp.
   * @param message The main error message.
   * @param error The associated error object or any other details.
   */
  error: (message: string, error?: any) => {
    console.error(`[ERROR] ${new Date().toISOString()}: ${message}`, error || '');
    // In a real-world scenario, this could send logs to a remote service.
  },

  /**
   * Logs an informational message to the console.
   * @param message The message to log.
   * @param data Any additional data to include.
   */
  info: (message: string, data?: any) => {
    console.info(`[INFO] ${new Date().toISOString()}: ${message}`, data || '');
  },

  /**
   * Logs a warning message to the console.
   * @param message The warning message.
   */
  warn: (message: string) => {
    console.warn(`[WARN] ${new Date().toISOString()}: ${message}`);
  },
};
