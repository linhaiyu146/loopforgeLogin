package com.springreport.usherdemo.dao;

import com.baomidou.mybatisplus.annotation.TableField;
import com.baomidou.mybatisplus.annotation.TableName;
import lombok.Data;

@Data
@TableName("sys_role")
public class Role {

    private int id;

    @TableField("roleName")
    private String roleName;

    @TableField("roleDesc")
    private String roleDesc;
}
