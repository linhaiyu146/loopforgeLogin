package com.springreport.usherdemo.controller;

public class Demo {
    public Object doAction(IRequest request) {
        Map result = new HashMap<>();
        IJson json = JsonFactory.create();
        // 只读取一次原始请求，缓存字符串，全程复用
        String read = request.read();
        try {
            // 1. 解析旧流程VO，拿到旧主键
            JSONObject oldRootJo = json.fromJson(read, JSONObject.class);
            Form oldForm = json.fromJson(oldRootJo.getJSONObject("onUserWF").toString(), Form.class);
            FormConvertor formConvertor = new FormConvertor();
            WorkflowDefinitionVO oldVo = (WorkflowDefinitionVO)formConvertor.fromForm(WorkflowDefinitionVO.class, oldForm);
            String oldPk = oldVo.getPrimaryKey();

            // ========== 停用旧流程：直接底层BO，不用构造IRequest ==========
            IWorkflowDefine bo = (IWorkflowDefine) ServiceLocator.find(IWorkflowDefine.class);
            String groupPk = SessionContext.getInstance().getClientInfo().getPk_group();
            // false = 停用
            bo.updateProcessValidation(oldPk, groupPk, false, false);

            // 插入数据库，生成新主键
            String focus_pk = this.saveWorkflowDefine(status, this.flowPackageId, this.getDesignerContext().getBillType(), wps);

            if (focus_pk != null) {
                // ========== 启用新流程：同样直接调用BO ==========
                // true = 启用
                bo.updateProcessValidation(focus_pk, groupPk, true, false);
                result.put("focus_pk", focus_pk);
                result.put("result", "success");
            } else {
                result.put("result", "danger");
            }
        } catch (Exception e) {
            result.put("result", "danger");
            result.put("value", e.getMessage());
            Logger.error("保存流程异常", e);
        }
        return result;
    }


    public Object doAction(IRequest request) {
        Map result = new HashMap<>();
        IJson json = JsonFactory.create();
        // 只读取一次原始请求，缓存字符串，全程复用
        String read = request.read();
        try {
            // 1. 解析旧流程VO，拿到旧主键
            JSONObject oldRootJo = json.fromJson(read, JSONObject.class);
            Form oldForm = json.fromJson(oldRootJo.getJSONObject("onUserWF").toString(), Form.class);
            FormConvertor formConvertor = new FormConvertor();
            WorkflowDefinitionVO oldVo = (WorkflowDefinitionVO)formConvertor.fromForm(WorkflowDefinitionVO.class, oldForm);
            String oldPk = oldVo.getPrimaryKey();

            // ========== 停用旧流程：直接底层BO，不用构造IRequest ==========
            IWorkflowDefine bo = (IWorkflowDefine) ServiceLocator.find(IWorkflowDefine.class);
            String groupPk = SessionContext.getInstance().getClientInfo().getPk_group();
            // false = 停用
            bo.updateProcessValidation(oldPk, groupPk, false, false);

            // 插入数据库，生成新主键
            String focus_pk = this.saveWorkflowDefine(status, this.flowPackageId, this.getDesignerContext().getBillType(), wps);

            if (focus_pk != null) {
                // ========== 启用新流程：同样直接调用BO ==========
                // true = 启用
                bo.updateProcessValidation(focus_pk, groupPk, true, false);
                result.put("focus_pk", focus_pk);
                result.put("result", "success");
            } else {
                result.put("result", "danger");
            }
        } catch (Exception e) {
            result.put("result", "danger");
            result.put("value", e.getMessage());
            Logger.error("保存流程异常", e);
        }
        return result;
    }
}
