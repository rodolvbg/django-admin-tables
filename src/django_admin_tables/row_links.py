from __future__ import annotations

from typing import TYPE_CHECKING, Any

from django.apps import apps
from django.contrib.admin.options import IS_POPUP_VAR
from django.contrib.admin.utils import quote
from django.forms import Media
from django.urls import NoReverseMatch, reverse

from .base import TableTemplatesMixin

if TYPE_CHECKING:
    from django.contrib.admin.helpers import InlineAdminFormSet
    from django.contrib.admin.views.main import ChangeList
    from django.db.models import Model
    from django.http import HttpRequest


class RowLinksMixin(TableTemplatesMixin):
    """Mixin making each whole row a link, on a ``ModelAdmin``'s changelist
    or in a tabular inline::

        class BookAdmin(RowLinksMixin, admin.ModelAdmin):
            row_link = True

            def get_row_link(self, request, obj):  # optional
                return reverse("book-detail", args=[obj.pk])

    A click anywhere on a row that isn't a link, a button or a field of its
    own opens it (Ctrl/Cmd, Shift or the middle button: in a new tab);
    selecting its text doesn't. By default, the object's change page (read
    only, for those who may only view it), in this admin site: none, for
    those who may not, or a model it hasn't. Not in a popup, where choosing
    a row picks it for a field.
    """

    #: Whether each row is a link (``get_row_link()``'s).
    row_link = False

    def get_row_link(self, request: HttpRequest, obj: Model) -> str | None:
        """Where the row ``obj`` leads: its change page, for those who may
        view or change it. None: the row isn't a link."""
        model_admin = self.admin_site._registry.get(type(obj))
        if model_admin is None or not model_admin.has_view_or_change_permission(
            request, obj
        ):
            return None
        opts = obj._meta
        try:
            return reverse(
                f"{self.admin_site.name}:{opts.app_label}_{opts.model_name}_change",
                args=[quote(obj.pk)],
            )
        except NoReverseMatch:
            return None

    @property
    def uses_row_links(self) -> bool:
        return bool(self.row_link) or (
            type(self).get_row_link is not RowLinksMixin.get_row_link
        )

    def get_changelist_extras(
        self, request: HttpRequest, cl: ChangeList
    ) -> dict[str, Any]:
        extras = super().get_changelist_extras(request, cl)
        if self.uses_row_links and IS_POPUP_VAR not in request.GET:
            # By the rows' order: the page's objects, as the table shows them.
            links = [self.get_row_link(request, obj) for obj in cl.result_list]
            if any(links):
                extras["row_links"] = {"links": links}
        return extras

    def get_inline_extras(
        self, request: HttpRequest, obj: Model | None
    ) -> dict[str, Any]:
        extras = super().get_inline_extras(request, obj)
        if self.uses_row_links and IS_POPUP_VAR not in request.GET:
            extras["row_links"] = {"request": request}
        return extras

    def inline_row_links(
        self, request: HttpRequest, formset: InlineAdminFormSet
    ) -> dict[str, str]:
        """An inline's row links, by the name of each saved row's primary key
        field (a hidden input of its row, in every theme)."""
        pk_name = formset.formset.model._meta.pk.name
        links = {}
        for form in formset.formset.forms:
            if form.instance.pk is None:
                continue
            link = self.get_row_link(request, form.instance)
            if link:
                links[form.add_prefix(pk_name)] = link
        return links

    @property
    def media(self) -> Media:
        media = super().media
        if self.uses_row_links:
            css = ["django_admin_tables/row-links.css"]
            if apps.is_installed("unfold"):
                css.append("django_admin_tables/row-links-unfold.css")
            media += Media(css={"all": css}, js=["django_admin_tables/row-links.js"])
        return media
