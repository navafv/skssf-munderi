from django.urls import path

from .account_views import AccountDetail, AccountList, AccountOrganizations, AccountPasswordReset
from .auth_views import LoginView, change_password, csrf, current_user, logout_view

urlpatterns = [
    path("auth/csrf/", csrf, name="auth-csrf"),
    path("auth/login/", LoginView.as_view(), name="auth-login"),
    path("auth/me/", current_user, name="auth-me"),
    path("auth/logout/", logout_view, name="auth-logout"),
    path("auth/password/", change_password, name="auth-password"),
    path("accounts/", AccountList.as_view(), name="account-list"),
    path("accounts/organizations/", AccountOrganizations.as_view(), name="account-organizations"),
    path("accounts/<int:pk>/", AccountDetail.as_view(), name="account-detail"),
    path("accounts/<int:pk>/reset-password/", AccountPasswordReset.as_view(), name="account-password-reset"),
]
