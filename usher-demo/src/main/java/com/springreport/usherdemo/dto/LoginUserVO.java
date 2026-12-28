package com.springreport.usherdemo.dto;

import java.math.BigInteger;

/**
 * 登录成功响应中的脱敏用户信息，不包含密码字段。
 */
public class LoginUserVO {

    private int id;
    private String username;
    private String email;
    private BigInteger phoneNum;

    public LoginUserVO() {
    }

    public LoginUserVO(int id, String username, String email, BigInteger phoneNum) {
        this.id = id;
        this.username = username;
        this.email = email;
        this.phoneNum = phoneNum;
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

    public String getEmail() {
        return email;
    }

    public void setEmail(String email) {
        this.email = email;
    }

    public BigInteger getPhoneNum() {
        return phoneNum;
    }

    public void setPhoneNum(BigInteger phoneNum) {
        this.phoneNum = phoneNum;
    }
}
