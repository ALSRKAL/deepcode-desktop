import { z } from "zod";
/** Agent 随每次工具调用附带的会话信息（`_meta["com.zcode/request-context"]`）。 */
export declare const requestContextSchema: z.ZodObject<{
    parent_span_id: z.ZodOptional<z.ZodString>;
    runtime_scope: z.ZodDefault<z.ZodEnum<{
        main: "main";
        subagent: "subagent";
    }>>;
    session_id: z.ZodOptional<z.ZodString>;
    span_id: z.ZodOptional<z.ZodString>;
    trace_id: z.ZodOptional<z.ZodString>;
    turn_id: z.ZodOptional<z.ZodString>;
    workspace_identity: z.ZodOptional<z.ZodString>;
    workspace_key: z.ZodOptional<z.ZodString>;
    workspace_path: z.ZodOptional<z.ZodString>;
    remote_session_id: z.ZodOptional<z.ZodString>;
    client_mode: z.ZodOptional<z.ZodString>;
    delivery_kind: z.ZodOptional<z.ZodString>;
}, z.core.$loose>;
//# sourceMappingURL=request-context.d.ts.map