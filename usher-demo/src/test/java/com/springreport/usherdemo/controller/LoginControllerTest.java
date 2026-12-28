package com.springreport.usherdemo.controller;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.springreport.usherdemo.dao.User;
import com.springreport.usherdemo.dto.LoginUser;
import com.springreport.usherdemo.service.AuthService;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;

import java.math.BigInteger;
import java.nio.charset.StandardCharsets;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@WebMvcTest(LoginController.class)
class LoginControllerTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @MockBean
    private AuthService authService;

    private User newUser() {
        User user = new User();
        user.setId(1);
        user.setUsername("admin");
        user.setEmail("admin@example.com");
        user.setPassword("secret");
        user.setPhoneNum(new BigInteger("13800138000"));
        return user;
    }

    private String bodyOf(MvcResult result) throws Exception {
        return result.getResponse().getContentAsString(StandardCharsets.UTF_8);
    }

    @Test
    void loginSuccessReturnsMaskedUserAndCreatesSession() throws Exception {
        when(authService.authenticate("admin", " secret ")).thenReturn(newUser());

        MvcResult result = mockMvc.perform(post("/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"username\":\" admin \",\"password\":\" secret \"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.code").value(200))
                .andExpect(jsonPath("$.message").value("登录成功"))
                .andExpect(jsonPath("$.data.id").value(1))
                .andExpect(jsonPath("$.data.username").value("admin"))
                .andExpect(jsonPath("$.data.email").value("admin@example.com"))
                .andExpect(jsonPath("$.data.phoneNum").value(13800138000L))
                .andExpect(jsonPath("$.data.password").doesNotExist())
                .andReturn();

        verify(authService).authenticate("admin", " secret ");

        String body = bodyOf(result);
        assertFalse(body.contains("password"));
        assertFalse(body.contains("secret"));

        MockHttpSession session = (MockHttpSession) result.getRequest().getSession(false);
        assertNotNull(session);
        Object loginUser = session.getAttribute("loginUser");
        assertNotNull(loginUser);
        assertTrue(loginUser instanceof LoginUser);
        LoginUser sessionUser = (LoginUser) loginUser;
        assertEquals(1, sessionUser.getId());
        assertEquals("admin", sessionUser.getUsername());

        String sessionJson = objectMapper.writeValueAsString(sessionUser);
        assertFalse(sessionJson.contains("password"));
    }

    @Test
    void loginUnknownUserReturns401WithoutSession() throws Exception {
        when(authService.authenticate("nobody", "secret")).thenReturn(null);

        MvcResult result = mockMvc.perform(post("/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"username\":\"nobody\",\"password\":\"secret\"}"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value(401))
                .andExpect(jsonPath("$.message").value("用户名或密码错误"))
                .andExpect(jsonPath("$.data").doesNotExist())
                .andReturn();

        assertNull(result.getRequest().getSession(false));
    }

    @Test
    void loginWrongPasswordReturns401IdenticalToUnknownUser() throws Exception {
        when(authService.authenticate("admin", "wrong")).thenReturn(null);
        when(authService.authenticate("nobody", "wrong")).thenReturn(null);

        MvcResult wrongPassword = mockMvc.perform(post("/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"username\":\"admin\",\"password\":\"wrong\"}"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value(401))
                .andExpect(jsonPath("$.message").value("用户名或密码错误"))
                .andReturn();

        MvcResult unknownUser = mockMvc.perform(post("/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"username\":\"nobody\",\"password\":\"wrong\"}"))
                .andExpect(status().isUnauthorized())
                .andReturn();

        assertEquals(bodyOf(unknownUser), bodyOf(wrongPassword));
        assertNull(wrongPassword.getRequest().getSession(false));
    }

    @ParameterizedTest
    @ValueSource(strings = {
            "{}",
            "{\"username\":\"admin\"}",
            "{\"password\":\"secret\"}",
            "{\"username\":\"\",\"password\":\"secret\"}",
            "{\"username\":\"   \",\"password\":\"secret\"}",
            "{\"username\":null,\"password\":\"secret\"}",
            "{\"username\":\"admin\",\"password\":\"\"}",
            "{\"username\":\"admin\",\"password\":\"   \"}",
            "{\"username\":\"admin\",\"password\":null}"
    })
    void loginInvalidParamsReturns400WithoutQueryingService(String content) throws Exception {
        MvcResult result = mockMvc.perform(post("/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(content))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value(400))
                .andExpect(jsonPath("$.message").value("用户名和密码不能为空"))
                .andReturn();

        verifyNoInteractions(authService);
        assertNull(result.getRequest().getSession(false));
    }

    @ParameterizedTest
    @ValueSource(strings = {
            "{\"username\":",
            "{\"username\":{\"value\":\"admin\"},\"password\":\"secret\"}",
            "{\"username\":\"admin\",\"password\":{\"value\":\"secret\"}}",
            "not-json"
    })
    void loginMalformedJsonReturns400(String content) throws Exception {
        MvcResult result = mockMvc.perform(post("/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(content))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value(400))
                .andExpect(jsonPath("$.message").value("请求参数格式错误"))
                .andReturn();

        verifyNoInteractions(authService);
        assertNull(result.getRequest().getSession(false));
    }

    @Test
    void loginEmptyBodyReturns400() throws Exception {
        MvcResult result = mockMvc.perform(post("/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(""))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value(400))
                .andReturn();

        verifyNoInteractions(authService);
        assertNull(result.getRequest().getSession(false));
    }

    @Test
    void loginJsonNullBodyReturns400() throws Exception {
        MvcResult result = mockMvc.perform(post("/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("null"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value(400))
                .andExpect(jsonPath("$.message").value("请求参数格式错误"))
                .andReturn();

        verifyNoInteractions(authService);
        assertNull(result.getRequest().getSession(false));
    }

    @Test
    void loginServiceExceptionReturns500WithoutLeakingDetails() throws Exception {
        when(authService.authenticate(anyString(), anyString()))
                .thenThrow(new RuntimeException("SQL syntax error near select * from sys_user secret-password"));

        MvcResult result = mockMvc.perform(post("/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"username\":\"admin\",\"password\":\"super-secret-pass\"}"))
                .andExpect(status().isInternalServerError())
                .andExpect(jsonPath("$.code").value(500))
                .andExpect(jsonPath("$.message").value("系统异常，请稍后重试"))
                .andReturn();

        String body = bodyOf(result);
        assertFalse(body.contains("SQL"));
        assertFalse(body.contains("sys_user"));
        assertFalse(body.contains("super-secret-pass"));
        assertFalse(body.contains("RuntimeException"));
        assertNull(result.getRequest().getSession(false));
    }

    @Test
    void getLoginReturns405() throws Exception {
        mockMvc.perform(get("/login"))
                .andExpect(status().isMethodNotAllowed());
    }
}
