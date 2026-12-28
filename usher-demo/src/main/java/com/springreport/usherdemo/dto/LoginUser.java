package com.springreport.usherdemo.dto;

import java.io.Serializable;

/**
 * 写入 HttpSession 的登录用户标识，不包含密码字段。
 */
public class LoginUser implements Serializable {

    private static final long serialVersionUID = 1L;

    private int id;
    private String username;

    public LoginUser() {
    }

    public LoginUser(int id, String username) {
        this.id = id;
        this.username = username;
    }

    public int getId() {
        return id;
    }

    public void setId(int id) {
        this.id = id;
    }

    public String getUsername() {
        return username;
    }

    public void setUsername(String username) {
        this.username = username;
    }
}
