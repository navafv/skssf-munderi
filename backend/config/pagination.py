from rest_framework.utils.urls import remove_query_param, replace_query_param


def page_links(request, page, size, count):
    url = request.build_absolute_uri()
    previous = None
    if page == 2:
        previous = remove_query_param(url, "page")
    elif page > 2:
        previous = replace_query_param(url, "page", page - 1)
    return {
        "next": replace_query_param(url, "page", page + 1) if page * size < count else None,
        "previous": previous,
    }
