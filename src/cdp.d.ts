/**
 * chrome-remote-interface 模块类型声明
 * 简化版：仅满足 TypeScript 编译需求，不做完整类型建模
 */
declare module 'chrome-remote-interface' {
  interface CDPClient {
    Page: any;
    Runtime: any;
    Network: any;
    Console: any;
    Log: any;
    close(): Promise<void>;
  }

  interface CDPOptions {
    host?: string;
    port?: number;
    target?: string | ((targets: any[]) => any);
  }

  function CDP(options: CDPOptions): Promise<CDPClient>;

  export = CDP;
  export type Client = CDPClient;
}
