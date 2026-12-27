package com.springreport.usherdemo.dao;

import com.baomidou.mybatisplus.annotation.TableField;
import com.baomidou.mybatisplus.annotation.TableName;
import lombok.Data;
import java.math.BigInteger;

@Data
@TableName("sys_user")
public class User {
    private int id;

    private String username;

    private String email;

    private String password;

    @TableField("phoneNum")
    private BigInteger phoneNum;

}
